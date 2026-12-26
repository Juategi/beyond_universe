import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Falta el elemento #root");

// El cliente de las fases anteriores se compila aparte para las pruebas de regresión.
const screen =
  import.meta.env.MODE === "workshop"
    ? import("./App").then(({ App }) => <App />)
    : import("./Player").then(({ Player }) => <Player />);
void screen.then((view) => createRoot(root).render(<StrictMode>{view}</StrictMode>));
