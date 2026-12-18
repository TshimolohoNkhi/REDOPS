import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AssessmentForm from "./AssessmentForm";

function setup(onCreate = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  render(<AssessmentForm onClose={onClose} onCreate={onCreate} />);
  return { onCreate, onClose, user: userEvent.setup() };
}

const saveButton = () => screen.getByRole("button", { name: /save|create/i });

describe("AssessmentForm", () => {
  it("cannot be saved until the name is long enough and permission is confirmed", async () => {
    const { user } = setup();
    expect(saveButton()).toBeDisabled();

    await user.type(screen.getByLabelText(/assessment name/i), "My app");
    expect(saveButton()).toBeDisabled(); // still no permission

    await user.click(screen.getByRole("checkbox"));
    expect(saveButton()).toBeEnabled();
  });

  it("stays disabled for a name of two characters", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/assessment name/i), "ab");
    await user.click(screen.getByRole("checkbox"));
    expect(saveButton()).toBeDisabled();
  });

  it("sends the trimmed name, target and permission when saved", async () => {
    const { user, onCreate } = setup();
    await user.type(screen.getByLabelText(/assessment name/i), "  My app  ");
    await user.click(screen.getByRole("checkbox"));
    await user.click(saveButton());

    expect(onCreate).toHaveBeenCalledTimes(1);
    const request = onCreate.mock.calls[0][0];
    expect(request.name).toBe("My app");
    expect(request.authorizationConfirmed).toBe(true);
    expect(request.environments[0].kind).toBe("development");
    expect(request.environments[0].targets[0]).toEqual({ kind: "localService", address: "localhost", port: 3000 });
  });

  it("shows the backend's error message and lets the user try again", async () => {
    const onCreate = vi.fn().mockRejectedValue(new Error("Scope must contain at least one target"));
    const { user } = setup(onCreate);
    await user.type(screen.getByLabelText(/assessment name/i), "My app");
    await user.click(screen.getByRole("checkbox"));
    await user.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Scope must contain at least one target");
    expect(saveButton()).toBeEnabled();
  });

  it("needs a port for a local service", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/assessment name/i), "My app");
    await user.click(screen.getByRole("checkbox"));
    await user.clear(screen.getByRole("spinbutton"));
    expect(saveButton()).toBeDisabled();
  });

  it("closes from the Cancel button", async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});
