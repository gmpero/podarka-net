import { CONFIG } from "../game.config.js";
import { validateConfig } from "./validate-config.js";

validateConfig(CONFIG);

export { CONFIG };
