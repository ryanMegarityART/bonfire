"""
Bonfire's how-to video as a 3D scene: a TV and two phones in a dim room, their screens playing the real
app's recordings, with the same captions and timing as the flat video.

Not run in CI: it needs Blender (written for Blender 5.3; uses only long-standing bpy calls and checks
the few names that changed). Make the inputs first with `npm run video`, which writes each screen alone to
video-out/screens/{tv,host,guest}.mp4 and the shared timeline to video-out/screens/timeline.json.

    blender -b -P scripts/video/blender/scene.py -- [options]

    --screens DIR      the recordings and timeline.json (default: video-out/screens)
    --shape wide|tall  1920x1080 or 1080x1920 (default: wide)
    --engine eevee|cycles   (default: eevee; both render on the GPU)
    --samples N        render samples (default: 64 for EEVEE, 128 for Cycles)
    --frames A-B       video frames to render, from 0 (default: all); e.g. 0-120
    --loop             only the short loop's frames (timeline.json "loop")
    --still N          render only frame N, to OUT/still-N.png (for comparing with the flat video)
    --font FILE        a .ttf/.otf for the captions (default: Blender's own font)
    --out DIR          where PNG frames go (default: video-out/blender/<shape>)
    --save FILE.blend  also save the scene, to look at it in Blender

Frames come out as OUT/00000.png, numbered like the flat video's. Encode them as docs/video.md shows.
"""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector

# ---------------------------------------------------------------------------------------------------
# Settings worth changing while comparing stills. Lengths in metres, angles in degrees.

ROOM_DARK = (0.010, 0.008, 0.008)
SCREEN_STRENGTH = 1.0  # emission; 1.0 with the Standard view shows the recordings' own colours
WARM = (1.0, 0.56, 0.36)  # the fire-coloured key light
CAPTION_COLOUR = (0.87, 0.85, 0.85)  # #f0eeee in linear light

TV_SCREEN_W = 1.21  # a 55" TV
TV_SCREEN_H = TV_SCREEN_W * 9 / 16
PHONE_SCREEN_W = 0.0705
PHONE_SCREEN_H = PHONE_SCREEN_W * 915 / 412  # the recordings' own shape

LENS_MM = 35
APERTURE_FSTOP = 2.8  # depth of field: the TV softens while the eye is on a phone

# Where things stand, per shape: camera at the origin height, looking along +Y.
LAYOUTS = {
    "wide": {
        "resolution": (1920, 1080),
        "camera": (0.0, 0.0, 1.15),
        "look_at": (0.0, 2.0, 1.05),
        "tv": {"location": (-0.42, 3.0, 1.18), "yaw": 6},
        "host": {"location": (0.190, 0.62, 1.035), "yaw": -8, "tilt": 8, "roll": 2},
        "guest": {"location": (0.285, 0.66, 1.030), "yaw": -14, "tilt": 8, "roll": -2},
        # The caption's centre, as fractions of the frame from its centre (y up), and its height.
        "caption": {"x": 0.0, "y": 0.39, "size": 0.085},
    },
    "tall": {
        "resolution": (1080, 1920),
        "camera": (0.0, 0.0, 1.15),
        "look_at": (0.0, 2.0, 1.12),
        "tv": {"location": (0.0, 3.0, 1.52), "yaw": 0},
        "host": {"location": (-0.052, 0.55, 0.985), "yaw": 6, "tilt": 8, "roll": 1},
        "guest": {"location": (0.052, 0.57, 0.985), "yaw": -6, "tilt": 8, "roll": -1},
        "caption": {"x": 0.0, "y": 0.42, "size": 0.05},
    },
}

# Calm camera: a slow sway that comes back to where it began, so the loop has no jump.
SWAY_METRES = 0.025
# Matches scripts/video/timeline.ts.
CAPTION_FADE = 0.35
LOOP_FADE = 0.8
FOCUS_FADE = 0.5

# ---------------------------------------------------------------------------------------------------


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="scene.py")
    p.add_argument("--screens", default="video-out/screens")
    p.add_argument("--shape", choices=["wide", "tall"], default="wide")
    p.add_argument("--engine", choices=["eevee", "cycles"], default="eevee")
    p.add_argument("--samples", type=int)
    p.add_argument("--frames")
    p.add_argument("--loop", action="store_true")
    p.add_argument("--still", type=int)
    p.add_argument("--font")
    p.add_argument("--out")
    p.add_argument("--save")
    return p.parse_args(argv)


def ease(v):
    t = min(1.0, max(0.0, v))
    return t * t * (3 - 2 * t)


# --- Timing, read the same way as timeline.ts --------------------------------------------------------


def caption_opacities(timeline, t):
    """Each caption's opacity at t seconds (before the closing fade)."""
    out = []
    for c in timeline["captions"]:
        if t < c["from"] or t >= c["to"]:
            out.append(0.0)
        else:
            out.append(min(ease((t - c["from"]) / CAPTION_FADE), ease((c["to"] - t) / CAPTION_FADE)))
    return out


def focus_weights(timeline, t):
    """How much the eye is on the TV, the host's phone and the friend's phone at t, summing to 1."""

    def weights(entry):
        device = entry["device"] if entry else None
        if device is None:
            return {"tv": 0.5, "host": 0.25, "guest": 0.25}
        return {d: 1.0 if d == device else 0.0 for d in ("tv", "host", "guest")}

    focus = timeline["focus"]
    index = -1
    for i, f in enumerate(focus):
        if f["at"] <= t:
            index = i
    now = weights(focus[index] if index >= 0 else None)
    if index < 0:
        return now
    before = weights(focus[index - 1] if index > 0 else None)
    k = ease((t - focus[index]["at"]) / FOCUS_FADE)
    return {d: before[d] + (now[d] - before[d]) * k for d in now}


def with_loop(value_at, t, start, end):
    """value_at(t), fading into value_at(start) over the last LOOP_FADE seconds, as frameAt does."""
    k = ease((t - (end - LOOP_FADE)) / LOOP_FADE)
    here = value_at(t)
    if k <= 0:
        return here
    there = value_at(start)
    if isinstance(here, dict):
        return {key: here[key] * (1 - k) + there[key] * k for key in here}
    if isinstance(here, list):
        return [a * (1 - k) + b * k for a, b in zip(here, there)]
    return here * (1 - k) + there * k


# --- Building the scene ------------------------------------------------------------------------------


def engine_name(choice):
    names = {item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    if choice == "cycles":
        return "CYCLES"
    # EEVEE was called BLENDER_EEVEE_NEXT in Blender 4.2 to 4.x and BLENDER_EEVEE before and after.
    return "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in names else "BLENDER_EEVEE"


def use_gpu_for_cycles(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            print(f"Cycles on {kind}: {', '.join(d.name for d in gpus)}")
            return
    print("No GPU found for Cycles; rendering on the CPU.")


def blended(material):
    """Lets a material be see-through in EEVEE (Cycles needs nothing)."""
    if hasattr(material, "surface_render_method"):
        material.surface_render_method = "BLENDED"
    elif hasattr(material, "blend_method"):
        material.blend_method = "BLEND"


def rounded_rect(name, width, height, radius, segments=10):
    """A flat rounded rectangle facing -Y (towards the camera), centred on its origin, with UVs 0..1."""
    points = []
    corners = [
        (width / 2 - radius, height / 2 - radius, 0),
        (-width / 2 + radius, height / 2 - radius, 90),
        (-width / 2 + radius, -height / 2 + radius, 180),
        (width / 2 - radius, -height / 2 + radius, 270),
    ]
    for cx, cz, start in corners:
        for i in range(segments + 1):
            a = math.radians(start + 90 * i / segments)
            points.append((cx + radius * math.cos(a), 0.0, cz + radius * math.sin(a)))
    # Clockwise seen from -Y, so the face's normal points at the camera.
    points.reverse()
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [list(range(len(points)))])
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        x, _, z = points[loop.vertex_index]
        uv.data[loop.index].uv = (x / width + 0.5, z / height + 0.5)
    mesh.update()
    return bpy.data.objects.new(name, mesh)


def screen_material(name, movie, frames):
    """Shows `movie` frame for frame, unlit, as a screen does."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    image = bpy.data.images.load(os.path.abspath(movie))
    image.colorspace_settings.name = "sRGB"
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Cubic"
    tex.extension = "EXTEND"
    tex.image_user.frame_duration = frames
    tex.image_user.frame_start = 1
    tex.image_user.frame_offset = 0
    tex.image_user.use_auto_refresh = True
    tex.image_user.use_cyclic = False
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = SCREEN_STRENGTH
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(tex.outputs["Color"], emit.inputs["Color"])
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def body_material(name, colour=(0.012, 0.012, 0.013), roughness=0.32):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def place(obj, spec):
    obj.location = spec["location"]
    obj.rotation_euler = (
        math.radians(spec.get("tilt", 0)),
        math.radians(spec.get("roll", 0)),
        math.radians(spec.get("yaw", 0)),
    )


def make_tv(collection, movie, frames, spec):
    root = bpy.data.objects.new("TV", None)
    collection.objects.link(root)
    screen = rounded_rect("TV screen", TV_SCREEN_W, TV_SCREEN_H, 0.004)
    screen.data.materials.append(screen_material("TV screen", movie, frames))
    collection.objects.link(screen)
    screen.parent = root
    bpy.ops.mesh.primitive_cube_add(size=1)
    body = bpy.context.active_object
    body.name = "TV body"
    body.scale = (TV_SCREEN_W + 0.03, 0.045, TV_SCREEN_H + 0.03)
    body.location = (0, 0.0235, 0)
    body.data.materials.append(body_material("TV body"))
    bevel = body.modifiers.new("Round", "BEVEL")
    bevel.width, bevel.segments = 0.006, 4
    body.parent = root
    # A low cabinet to stand on, so the TV is not floating.
    bpy.ops.mesh.primitive_cube_add(size=1)
    cabinet = bpy.context.active_object
    cabinet.name = "Cabinet"
    cabinet.scale = (1.8, 0.42, 0.55)
    cabinet.location = (0, 0.12, -TV_SCREEN_H / 2 - 0.14 - 0.275)
    cabinet.data.materials.append(body_material("Cabinet", (0.035, 0.026, 0.022), 0.6))
    cabinet.parent = root
    for obj in (body, cabinet):
        for c in obj.users_collection:
            c.objects.unlink(obj)
        collection.objects.link(obj)
    place(root, spec)
    return root, screen


def make_phone(collection, name, movie, frames, spec):
    root = bpy.data.objects.new(name, None)
    collection.objects.link(root)
    screen = rounded_rect(f"{name} screen", PHONE_SCREEN_W, PHONE_SCREEN_H, 0.0085)
    screen.data.materials.append(screen_material(f"{name} screen", movie, frames))
    collection.objects.link(screen)
    screen.parent = root
    bpy.ops.mesh.primitive_cube_add(size=1)
    body = bpy.context.active_object
    body.name = f"{name} body"
    body.scale = (PHONE_SCREEN_W + 0.006, 0.0082, PHONE_SCREEN_H + 0.006)
    body.location = (0, 0.0043, 0)
    body.data.materials.append(body_material(f"{name} body"))
    bevel = body.modifiers.new("Round", "BEVEL")
    bevel.width, bevel.segments = 0.0035, 6
    body.parent = root
    for c in body.users_collection:
        c.objects.unlink(body)
    collection.objects.link(body)
    place(root, spec)
    return root, screen


def make_room(collection):
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "Floor"
    floor.data.materials.append(body_material("Floor", (0.02, 0.016, 0.014), 0.7))
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 4.2, 5), rotation=(math.radians(90), 0, 0))
    wall = bpy.context.active_object
    wall.name = "Wall"
    wall.data.materials.append(body_material("Wall", (0.03, 0.024, 0.022), 0.9))
    for obj in (floor, wall):
        for c in obj.users_collection:
            c.objects.unlink(obj)
        collection.objects.link(obj)

    def area(name, location, rotation, colour, power, size):
        data = bpy.data.lights.new(name, "AREA")
        data.color, data.energy, data.size = colour, power, size
        light = bpy.data.objects.new(name, data)
        light.location, light.rotation_euler = location, [math.radians(a) for a in rotation]
        collection.objects.link(light)

    # A warm low glow from the front left, like a fire, and a cool faint light behind for the edges.
    area("Glow", (-1.6, 0.4, 0.5), (70, 0, -60), WARM, 90, 1.2)
    area("Rim", (1.8, 3.8, 2.6), (-60, 0, 150), (0.55, 0.65, 1.0), 25, 1.5)

    world = bpy.data.worlds.new("Room")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*ROOM_DARK, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    bpy.context.scene.world = world


def frame_height_at(camera_data, distance, aspect):
    """The height of the picture at `distance` in front of the camera (sensor_fit AUTO: the sensor
    width spans the picture's longer side)."""
    longer = 2 * distance * camera_data.sensor_width / (2 * camera_data.lens)
    return longer / aspect if aspect >= 1 else longer


def make_captions(collection, camera, timeline, layout, font_path):
    """One text per caption, in front of the camera, each with an opacity it is keyed on."""
    scene = bpy.context.scene
    w, h = layout["resolution"]
    aspect = w / h
    distance = 0.5
    frame_h = frame_height_at(camera.data, distance, aspect)
    frame_w = frame_h * aspect
    spec = layout["caption"]
    font = bpy.data.fonts.load(os.path.abspath(font_path)) if font_path else None
    texts = []
    for i, c in enumerate(timeline["captions"]):
        curve = bpy.data.curves.new(f"Caption {i + 1}", "FONT")
        curve.body = c["text"]
        curve.align_x, curve.align_y = "CENTER", "CENTER"
        curve.size = spec["size"] * frame_h
        if font:
            curve.font = font
        text = bpy.data.objects.new(f"Caption {i + 1}", curve)
        text.parent = camera
        text.location = (spec["x"] * frame_w, spec["y"] * frame_h, -distance)
        mat = bpy.data.materials.new(f"Caption {i + 1}")
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        emit = nodes.new("ShaderNodeEmission")
        emit.inputs["Color"].default_value = (*CAPTION_COLOUR, 1)
        clear = nodes.new("ShaderNodeBsdfTransparent")
        mix = nodes.new("ShaderNodeMixShader")
        out = nodes.new("ShaderNodeOutputMaterial")
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(emit.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs["Surface"])
        blended(mat)
        curve.materials.append(mat)
        collection.objects.link(text)
        texts.append(mix.inputs["Fac"])
    return texts


def key_everything(camera, captions, targets, look_at, timeline, fps, frames):
    """Keys, on every frame, the caption opacities, the camera's sway and aim, and where it focuses."""
    start, end = 0.0, timeline["duration"]
    base = Vector(camera.location)
    look = Vector(look_at)
    for frame in range(frames):
        t = frame / fps
        scene_frame = frame + 1
        for socket, opacity in zip(captions, with_loop(lambda s: caption_opacities(timeline, s), t, start, end)):
            socket.default_value = opacity
            socket.keyframe_insert("default_value", frame=scene_frame)
        weights = with_loop(lambda s: focus_weights(timeline, s), t, start, end)
        # Aim a little towards where the eye should be; sway slowly; focus on it.
        aim = look.copy()
        for device, w in weights.items():
            aim += (targets[device] - look) * w * 0.12
        sway = math.sin(2 * math.pi * t / end)
        camera.location = base + Vector((SWAY_METRES * sway, 0, SWAY_METRES * 0.4 * math.sin(4 * math.pi * t / end)))
        camera.rotation_euler = (aim - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.keyframe_insert("location", frame=scene_frame)
        camera.keyframe_insert("rotation_euler", frame=scene_frame)
        distance = sum((targets[d] - camera.location).length * w for d, w in weights.items())
        camera.data.dof.focus_distance = distance
        camera.data.dof.keyframe_insert("focus_distance", frame=scene_frame)


def main():
    args = parse_args()
    screens = os.path.abspath(args.screens)
    with open(os.path.join(screens, "timeline.json")) as f:
        timeline = json.load(f)
    fps = timeline.get("fps", 30)
    frames = round(timeline["duration"] * fps)
    layout = LAYOUTS[args.shape]
    out_dir = os.path.abspath(args.out or os.path.join("video-out", "blender", args.shape))
    os.makedirs(out_dir, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = engine_name(args.engine)
    if args.engine == "cycles":
        use_gpu_for_cycles(scene)
        scene.cycles.samples = args.samples or 128
        scene.cycles.use_denoising = True
    else:
        scene.eevee.taa_render_samples = args.samples or 64
    scene.render.resolution_x, scene.render.resolution_y = layout["resolution"]
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.frame_start, scene.frame_end = 1, frames
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    # Standard, not AgX/Filmic: the screens must keep the app's own colours.
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"

    collection = scene.collection
    make_room(collection)
    movie = lambda d: os.path.join(screens, f"{d}.mp4")  # noqa: E731
    tv, tv_screen = make_tv(collection, movie("tv"), frames, layout["tv"])
    host, host_screen = make_phone(collection, "Your phone", movie("host"), frames, layout["host"])
    guest, guest_screen = make_phone(collection, "A friend's phone", movie("guest"), frames, layout["guest"])

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = LENS_MM
    cam_data.sensor_fit = "AUTO"
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = APERTURE_FSTOP
    camera = bpy.data.objects.new("Camera", cam_data)
    camera.location = layout["camera"]
    collection.objects.link(camera)
    scene.camera = camera

    bpy.context.view_layer.update()
    targets = {
        "tv": tv_screen.matrix_world.translation.copy(),
        "host": host_screen.matrix_world.translation.copy(),
        "guest": guest_screen.matrix_world.translation.copy(),
    }
    captions = make_captions(collection, camera, timeline, layout, args.font)
    key_everything(camera, captions, targets, layout["look_at"], timeline, fps, frames)

    if args.save:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save))

    if args.still is not None:
        scene.frame_set(args.still + 1)
        scene.render.filepath = os.path.join(out_dir, f"still-{args.still:05d}.png")
        bpy.ops.render.render(write_still=True)
        return

    first, last = 0, frames - 1
    if args.loop:
        loop = timeline["loop"]
        first, last = round(loop["start"] * fps), round(loop["end"] * fps) - 1
    if args.frames:
        a, _, b = args.frames.partition("-")
        first, last = int(a), int(b or a)
    # Frame by frame, named by the video's own frame number, so a range can be rendered again on its own.
    for frame in range(first, last + 1):
        scene.frame_set(frame + 1)
        scene.render.filepath = os.path.join(out_dir, f"{frame:05d}.png")
        bpy.ops.render.render(write_still=True)
        print(f"frame {frame} of {frames - 1}")


main()
