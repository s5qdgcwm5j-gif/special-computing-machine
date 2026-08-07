import "./storagePolyfill.js";
import React from "react";
import ReactDOM from "react-dom/client";
import Marginalia from "./Marginalia.jsx";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Marginalia />
  </React.StrictMode>
);
