import { TV_FIXTURES } from "@/components/qa/tv-fixtures";
import { qaTvPage } from "@/tv/qa";

/** /qa/tv-press: the TV waiting for OK before it plays sound, for QA screenshots. Never served in production. */
export const GET = () => qaTvPage(TV_FIXTURES.press);
