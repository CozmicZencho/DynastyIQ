import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { installGlobalErrorLogging, logger } from "./services/logger";
import "./index.css";

// Dark theme by default; a theme setting can be added later.
document.documentElement.classList.add("dark");

installGlobalErrorLogging();
logger.info("Frontend started");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
