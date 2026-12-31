import { TV_FIXTURES } from "@/components/qa/tv-fixtures";
import { qaTvPage } from "@/tv/qa";

/** /qa/tv-pair: the TV waiting for a phone, for QA screenshots. Never served in production. */
export const GET = () => qaTvPage(TV_FIXTURES.pair);
