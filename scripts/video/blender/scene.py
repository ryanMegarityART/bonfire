"""
Bonfire's how-to video as a 3D scene: a TV and two phones in a dim room, their screens playing the real
app's recordings, with the same captions and timing as the flat video.

Not run in CI: it needs Blender (written for Blender 5.3; uses only long-standing bpy calls and checks
the few names that changed). Make the inputs first with `npm run video`, which writes each screen alone to
video-out/screens/{tv,host,guest}.mp4 and the shared timeline to video-out/screens/timeline.json.

    blender -b -P scripts/video/blender/scene.py -- [options]

    --screens DIR      the recordings and timeline.json (default: video-out/screens; the short loop's
                       are in video-out/screens-loop)
    --shape wide|tall  1920x1080 or 1080x1920 (default: wide)
    --engine eevee|cycles   (default: eevee; both render on the GPU)
    --samples N        render samples (default: 64 for EEVEE, 128 for Cycles)
    --frames A-B       video frames to render, from 0 (default: all); e.g. 0-120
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

# Calm camera: a slow sway on top of the story's moves, back where it began so the loop has no jump.
SWAY_METRES = 0.006
# Matches scripts/video/timeline.ts and stage.ts.
CAPTION_FADE = 0.35
CAMERA_SECONDS = 1.0
GLOW_SECONDS = 0.8
UNLIT = (255, 140, 80)  # the TV's light before it plays anything: the fire's colour
# The share of the picture's height kept for the caption at the top (stage.ts CAPTION_BAND).
CAPTION_BAND = {"wide": 150 / 1080, "tall": 230 / 1920}

# The light: the fire's strength (flickering with fire_at), and the TV's light on the room and phones.
FIRE_WATTS = 140
TV_GLOW_WATTS = 60

# ---------------------------------------------------------------------------------------------------


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="scene.py")
    p.add_argument("--screens", default="video-out/screens")
    p.add_argument("--shape", choices=["wide", "tall"], default="wide")
    p.add_argument("--engine", choices=["eevee", "cycles"], default="eevee")
    p.add_argument("--samples", type=int)
    p.add_argument("--frames")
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
    """Each caption's opacity at t seconds."""
    out = []
    for c in timeline["captions"]:
        if t < c["from"] or t >= c["to"]:
            out.append(0.0)
        else:
            out.append(min(ease((t - c["from"]) / CAPTION_FADE), ease((c["to"] - t) / CAPTION_FADE)))
    return out


def view_at(timeline, t):
    """The camera as in timeline.ts cameraAt: (view before, view now, eased progress)."""
    keys = timeline["camera"]
    index = 0
    for i, k in enumerate(keys):
        if k["at"] <= t:
            index = i
    key = keys[index]
    if index == 0:
        return key["view"], key["view"], 1.0
    return keys[index - 1]["view"], key["view"], ease((t - key["at"]) / key.get("seconds", CAMERA_SECONDS))


def glow_at(timeline, t):
    """The light the TV casts at t (timeline.ts glowAt): its colour at full brightness, 0..1 RGB, and
    how lit it is, 0 before anything plays (then the colour is the fire's)."""
    shots = [s for s in timeline["shots"] if s["device"] == "tv"]
    index = 0
    for i, s in enumerate(shots):
        if s["at"] <= t:
            index = i
    now = shots[index].get("glow")
    before = shots[index - 1].get("glow") if index > 0 else now

    def hue(c):
        r, g, b = c or UNLIT
        peak = max(r, g, b, 1)
        return [v / peak for v in (r, g, b)]

    a, b = hue(before), hue(now)
    k = ease((t - shots[index]["at"]) / GLOW_SECONDS)
    lit_a, lit_b = (1.0 if before else 0.0), (1.0 if now else 0.0)
    return [a[i] + (b[i] - a[i]) * k for i in range(3)], lit_a + (lit_b - lit_a) * k


def fire_at(t, length):
    """The firelight's strength, about 1, the same at both ends (timeline.ts fireAt)."""
    p = 2 * math.pi * t / length
    return 1 + 0.06 * math.sin(3 * p) + 0.04 * math.sin(7 * p + 1.3) + 0.025 * math.sin(13 * p + 0.4)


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
        return light

    # A warm low glow from the front left, like a fire, and a cool faint light behind for the edges.
    fire = area("Fire", (-1.6, 0.4, 0.5), (70, 0, -60), WARM, FIRE_WATTS, 1.2)
    area("Rim", (1.8, 3.8, 2.6), (-60, 0, 150), (0.55, 0.65, 1.0), 25, 1.5)

    world = bpy.data.worlds.new("Room")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*ROOM_DARK, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    bpy.context.scene.world = world
    return fire


def make_tv_light(collection, tv_screen):
    """The TV's own light on the room and the phones: an area light the size of its screen, just in
    front of it, coloured by what plays (keyed in key_everything)."""
    data = bpy.data.lights.new("TV light", "AREA")
    data.shape = "RECTANGLE"
    data.size, data.size_y = TV_SCREEN_W, TV_SCREEN_H
    data.energy = 0
    light = bpy.data.objects.new("TV light", data)
    collection.objects.link(light)
    light.parent = tv_screen
    light.location = (0, -0.02, 0)
    # Area lights shine along their -Z; turn that to the screen's -Y, towards the room.
    light.rotation_euler = (math.radians(-90), 0, 0)
    return light


def frame_height_at(camera_data, distance, aspect, lens=LENS_MM):
    """The height of the picture at `distance` in front of the camera with a `lens` (sensor_fit AUTO:
    the sensor width spans the picture's longer side)."""
    longer = 2 * distance * camera_data.sensor_width / (2 * lens)
    return longer / aspect if aspect >= 1 else longer


def make_captions(collection, camera, timeline, layout, font_path):
    """One text per caption, in front of the camera, each with an opacity it is keyed on. They hang from
    a holder that key_everything shrinks across the picture as the lens lengthens, so they keep their
    size on screen. Returns the opacities and the holder."""
    scene = bpy.context.scene
    w, h = layout["resolution"]
    aspect = w / h
    distance = 0.5
    frame_h = frame_height_at(camera.data, distance, aspect)
    frame_w = frame_h * aspect
    spec = layout["caption"]
    font = bpy.data.fonts.load(os.path.abspath(font_path)) if font_path else None
    holder = bpy.data.objects.new("Captions", None)
    collection.objects.link(holder)
    holder.parent = camera
    texts = []
    for i, c in enumerate(timeline["captions"]):
        curve = bpy.data.curves.new(f"Caption {i + 1}", "FONT")
        curve.body = c["text"]
        curve.align_x, curve.align_y = "CENTER", "CENTER"
        curve.size = spec["size"] * frame_h
        if font:
            curve.font = font
        text = bpy.data.objects.new(f"Caption {i + 1}", curve)
        text.parent = holder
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
    return texts, holder


def camera_pose(view, screens, base, look_at, camera_data, aspect, band, front):
    """Where the camera stands, the point it looks at and its lens for a view (timeline.ts View): in
    front of a screen, far enough that the screen's height fills `fill` of the picture under the
    caption. It never goes past the phones (y `front`): to come closer to the TV it zooms instead."""
    if not view.get("device"):
        return Vector(base), Vector(look_at), LENS_MM
    obj, width, height = screens[view["device"]]
    point = view.get("point") or {"x": 0.5, "y": 0.5}
    fill = view.get("fill", 0.85)
    m = obj.matrix_world
    target = m @ Vector(((point["x"] - 0.5) * width, 0, (0.5 - point["y"]) * height))
    normal = (m.to_3x3() @ Vector((0, -1, 0))).normalized()
    up = (m.to_3x3() @ Vector((0, 0, 1))).normalized()
    per_metre = frame_height_at(camera_data, 1.0, aspect)  # picture height one metre away
    distance = height / (fill * (1 - band) * per_metre)
    # A whole screen stays inside the picture; a close-up may crop it.
    widest = width * (0.36 if fill > 1 else 1)
    distance = max(distance, widest / (0.96 * per_metre * aspect))
    # Look a little above the point, so it sits in the middle of the picture under the caption.
    lens = LENS_MM
    if normal.y < -1e-6 and target.y + normal.y * distance > front:
        nearest = (target.y - front) / -normal.y
        lens = LENS_MM * nearest / distance
        distance = nearest
    lift = up * (band / 2 * frame_height_at(camera_data, distance, aspect, lens))
    return target + normal * distance + lift, target + lift, lens


def key_everything(scene, camera, captions, holder, screens, layout, shape, timeline, fps, frames, fire, tv_light):
    """Keys, on every frame: caption opacities, the camera's moves (the story's), its focus, the fire's
    flicker and the TV's light. The timeline already ends where it began, so all of these loop."""
    length = timeline["duration"]
    w, h = layout["resolution"]
    aspect = w / h
    band = CAPTION_BAND[shape]
    # The camera stays a little in front of the nearer phone.
    front = min(screens["host"][0].matrix_world.translation.y, screens["guest"][0].matrix_world.translation.y) - 0.12
    for frame in range(frames):
        t = frame / fps
        scene_frame = frame + 1
        for socket, opacity in zip(captions, caption_opacities(timeline, t)):
            socket.default_value = opacity
            socket.keyframe_insert("default_value", frame=scene_frame)

        before, now, k = view_at(timeline, t)
        pa, la, lens_a = camera_pose(before, screens, layout["camera"], layout["look_at"], camera.data, aspect, band, front)
        pb, lb, lens_b = camera_pose(now, screens, layout["camera"], layout["look_at"], camera.data, aspect, band, front)
        # The point looked at moves straight; the distance changes by the same ratio each moment (as the
        # flat stage's zoom does), so going in close is as calm as coming out.
        look = la.lerp(lb, k)
        oa, ob = pa - la, pb - lb
        distance = oa.length ** (1 - k) * ob.length**k
        position = look + oa.normalized().lerp(ob.normalized(), k).normalized() * distance
        sway = Vector(
            (
                SWAY_METRES * math.sin(2 * math.pi * t / length),
                0,
                SWAY_METRES * 0.5 * math.sin(4 * math.pi * t / length),
            )
        )
        camera.location = position + sway
        camera.rotation_euler = (look - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.keyframe_insert("location", frame=scene_frame)
        camera.keyframe_insert("rotation_euler", frame=scene_frame)
        camera.data.lens = lens_a ** (1 - k) * lens_b**k
        camera.data.keyframe_insert("lens", frame=scene_frame)
        holder.scale = (LENS_MM / camera.data.lens, LENS_MM / camera.data.lens, 1)
        holder.keyframe_insert("scale", frame=scene_frame)
        # Focus on what the camera looks at; when it shows everything, on the TV.
        camera.data.dof.focus_distance = (look - camera.location).length
        camera.data.dof.keyframe_insert("focus_distance", frame=scene_frame)

        fire.data.energy = FIRE_WATTS * fire_at(t, length)
        fire.data.keyframe_insert("energy", frame=scene_frame)
        colour, lit = glow_at(timeline, t)
        tv_light.data.color = colour
        tv_light.data.energy = TV_GLOW_WATTS * (0.15 + 0.85 * lit)
        tv_light.data.keyframe_insert("color", frame=scene_frame)
        tv_light.data.keyframe_insert("energy", frame=scene_frame)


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
    fire = make_room(collection)
    movie = lambda d: os.path.join(screens, f"{d}.mp4")  # noqa: E731
    tv, tv_screen = make_tv(collection, movie("tv"), frames, layout["tv"])
    host, host_screen = make_phone(collection, "Your phone", movie("host"), frames, layout["host"])
    guest, guest_screen = make_phone(collection, "A friend's phone", movie("guest"), frames, layout["guest"])

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = LENS_MM
    cam_data.clip_start = 0.02  # close-ups of a phone are about 20 cm away
    cam_data.sensor_fit = "AUTO"
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = APERTURE_FSTOP
    camera = bpy.data.objects.new("Camera", cam_data)
    camera.location = layout["camera"]
    collection.objects.link(camera)
    scene.camera = camera

    tv_light = make_tv_light(collection, tv_screen)
    bpy.context.view_layer.update()
    screens_by_device = {
        "tv": (tv_screen, TV_SCREEN_W, TV_SCREEN_H),
        "host": (host_screen, PHONE_SCREEN_W, PHONE_SCREEN_H),
        "guest": (guest_screen, PHONE_SCREEN_W, PHONE_SCREEN_H),
    }
    captions, holder = make_captions(collection, camera, timeline, layout, args.font)
    key_everything(
        scene, camera, captions, holder, screens_by_device, layout, args.shape, timeline, fps, frames, fire, tv_light
    )

    if args.save:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save))

    if args.still is not None:
        scene.frame_set(args.still + 1)
        scene.render.filepath = os.path.join(out_dir, f"still-{args.still:05d}.png")
        bpy.ops.render.render(write_still=True)
        return

    first, last = 0, frames - 1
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
