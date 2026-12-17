import { OpponentWindow } from "./OpponentPanel";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";
import "./battle.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {location.hash.startsWith("#opponent-") ? <OpponentWindow /> : <App />}
  </React.StrictMode>,
);
