import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StateCard } from "@/components/StateCard";

describe("StateCard", () => {
  it("renders plain-language state copy, action button, and trace link", () => {
    const onAction = vi.fn();
    render(
      <StateCard
        tone="error"
        label="Error"
        heading="That did not go through."
        body="Something broke on my side. Trace tr-8f21."
        actionLabel="Retry"
        onAction={onAction}
        traceId="tr-8f21"
      />
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("That did not go through.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open trace tr-8f21/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
