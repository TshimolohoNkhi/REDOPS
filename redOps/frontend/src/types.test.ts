import { describe, expect, it } from "vitest";
import { likelyServiceForPort, potentialPlaintextService, serviceLabel, targetLabel } from "./types";

describe("targetLabel", () => {
  it("shows a network range as written", () => {
    expect(targetLabel({ kind: "network", address: "192.0.2.0/24", port: null })).toBe("192.0.2.0/24");
  });
  it("adds the port when there is one", () => {
    expect(targetLabel({ kind: "localService", address: "localhost", port: 3000 })).toBe("localhost:3000");
    expect(targetLabel({ kind: "host", address: "example.com", port: null })).toBe("example.com");
  });
});

describe("service labels", () => {
  it("guesses from the port number and says it is a guess", () => {
    expect(likelyServiceForPort(22)).toBe("SSH");
    expect(likelyServiceForPort(54321)).toBe("Unknown service");
    expect(serviceLabel(22, null)).toBe("Likely SSH");
  });
  it("prefers what the server actually said", () => {
    expect(serviceLabel(8080, { name: "HTTP", evidence: "HTTP/1.0 200 OK" })).toBe("HTTP");
  });
});

describe("potentialPlaintextService", () => {
  it("flags FTP, Telnet and HTTP", () => {
    expect(potentialPlaintextService(21, null)).toBe("Likely FTP");
    expect(potentialPlaintextService(23, null)).toBe("Likely Telnet");
    expect(potentialPlaintextService(80, { name: "HTTP", evidence: "x" })).toBe("HTTP");
  });
  it("does not flag encrypted or unrelated services", () => {
    expect(potentialPlaintextService(22, null)).toBeNull();
    expect(potentialPlaintextService(443, null)).toBeNull();
    expect(potentialPlaintextService(54321, null)).toBeNull();
  });
});
