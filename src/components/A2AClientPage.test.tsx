import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { A2AClientPage } from "./A2AClientPage";

describe("A2AClientPage", () => {
  it("renders the client shell", () => {
    render(<A2AClientPage />);

    expect(screen.getByText("A2A Client")).toBeInTheDocument();
    expect(screen.getAllByText("UiPath Web Search Agent").length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText("Message the selected agent")).toBeInTheDocument();
  });
});
