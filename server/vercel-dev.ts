import express from "express";
import handler from "./vercel";

// Only used by `vercel dev`; production invokes the exported handler directly.
const server = express();
server.use(handler);
server.listen(Number(process.env.PORT || 3002), "0.0.0.0");
