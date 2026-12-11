import { createApp } from "./app.js";
import { config } from "./config.js";

const { app } = await createApp();
const server = app.listen(config.port, config.host, () => {
  const shown = config.host === "0.0.0.0" ? "localhost" : config.host;
  console.log(`Discusr is running at http://${shown}:${config.port}`);
});

server.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
