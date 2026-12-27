# About this project

I write about AI on Substack, and my posts got long enough that I could not find my own sentences any more. So I built a search tool over them, and then I made it check itself.

You ask a question. It finds the passages that look closest, writes a short answer, and ties every line to the passage it came from. A separate checker reads each line next to its citation and removes the ones the passage does not support. If nothing survives, it refuses and shows you the closest passages instead. You can open any answer and see exactly which passages came back, how each one scored at every stage, and how long it took.

The part I care about is the second half. The system scores itself on fixed question sets, proposes one change at a time, tests each change in shadow, and only keeps it if it passes four rules: the fix works, nothing important breaks, the score on questions it has never seen does not drop, and it stays inside the speed and cost budget. Every change it rejected stays in the app with the rule that rejected it.

Built with FastAPI, Qdrant, local ONNX embeddings and a cross-encoder, SQLite for the audit trail, and Next.js for the interface. It runs on Railway.

Live: https://web-production-689a1fd7.up.railway.app
API: https://api-production-6f89ed9e.up.railway.app/docs
