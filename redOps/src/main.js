import { invoke } from "@tauri-apps/api/core";
import "./style.css";

document.querySelector("#greet").addEventListener("click", async () => {
  const name = document.querySelector("#name").value.trim() || "operator";
  const result = document.querySelector("#result");
  try {
    result.textContent = await invoke("greet", { name });
  } catch {
    result.textContent = `Welcome, ${name}. Your workspace is ready.`;
  }
});
