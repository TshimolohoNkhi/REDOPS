import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Remove rendered screens between tests so they cannot affect each other.
afterEach(() => cleanup());

// jsdom does not implement scrolling.
Element.prototype.scrollIntoView = () => {};
