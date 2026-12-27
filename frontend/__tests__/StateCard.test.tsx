import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StateCard } from "@/components/StateCard";

describe("StateCard", () => {
  it("renders plain-language state copy, action button, and trace link", () => {
    const onAction = vi.fn();
    render(
      <StateCard
        label="Something broke"
        tone="error"
        heading="Retrieval failed"
        body="The search step failed. Trace tr-8f21."
        actionLabel="Retry"
        onAction={onAction}
        traceId="tr-8f21"
      />
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Retrieval failed")).toBeInTheDocument();
    expect(screen.getByText(/Open trace tr-8f21/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("stays a status region when the tone is neutral", () => {
    render(<StateCard heading="Nothing asked yet." body="Ask anything about the posts." />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
