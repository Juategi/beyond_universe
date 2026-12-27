import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("The #root element is missing");

// The client from earlier phases is built separately for the regression tests.
const screen =
  import.meta.env.MODE === "workshop"
    ? import("./App").then(({ App }) => <App />)
    : import("./Player").then(({ Player }) => <Player />);
void screen.then((view) => createRoot(root).render(<StrictMode>{view}</StrictMode>));
