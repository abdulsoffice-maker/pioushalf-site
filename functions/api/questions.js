// GET /api/questions -> the questionnaire for the join page.
import { QUESTIONS, MARITAL } from "../_questions.js";
export const onRequestGet = () => new Response(JSON.stringify({ questions: QUESTIONS, marital: MARITAL }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
