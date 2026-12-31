import { TV_FIXTURES } from "@/components/qa/tv-fixtures";
import { qaTvPage } from "@/tv/qa";

/** /qa/tv-play: the TV playing a made-up party, for QA screenshots. Never served in production. */
export const GET = () => qaTvPage(TV_FIXTURES.play);
