// Test-only deterministic provider. Production never imports or starts this server.
import http from "node:http";
http
  .createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (req.url != "/v1/responses") {
      res.end("test provider");
      return;
    }
    const body = JSON.parse(raw);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const emit = (e) => res.write("data: " + JSON.stringify(e) + "\n\n");
    const text =
      body.input.filter((i) => i.role === "user").at(-1)?.content ?? "";
    if (text.includes("slow")) {
      emit({ type: "response.output_text.delta", delta: "Working on it. " });
      const timer = setTimeout(() => {
        emit({ type: "response.output_text.delta", delta: "Finished." });
        emit({
          type: "response.completed",
          response: { id: "mock", output: [] },
        });
        res.end();
      }, 4000);
      req.on("close", () => clearTimeout(timer));
      return;
    }
    emit({ type: "response.output_text.delta", delta: "Hello, Samson. " });
    await new Promise((r) => setTimeout(r, 80));
    emit({
      type: "response.output_text.delta",
      delta: "Ready to help with your next idea.",
    });
    emit({ type: "response.completed", response: { id: "mock", output: [] } });
    res.end();
  })
  .listen(4319, "127.0.0.1");
