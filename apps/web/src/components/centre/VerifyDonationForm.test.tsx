import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VerifyDonationForm } from "@/components/centre/VerifyDonationForm";
import { createMockProvider } from "@/lib/data/mock";
import { DEMO_CENTRE, mockStore } from "@/lib/data/mock/store";
import type { Donation } from "@/lib/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const donation: Donation = {
  donationId: "don-1003",
  donorUserId: "user-demo-donor",
  donorName: "Demo Donor — Asha Rao",
  itemType: "BLANKET",
  quantity: 25,
  condition: "GENTLY_USED",
  status: "RECEIVED",
  receivedQuantity: 25,
  version: 2,
  centreId: DEMO_CENTRE.centreId,
  centreName: DEMO_CENTRE.name,
  createdAt: "2026-12-11T09:30:00.000Z",
  updatedAt: "2026-12-12T11:00:00.000Z",
};

const centreActor = {
  userId: "user-demo-centre",
  name: "Demo Centre Staff — Karthik Subramanian",
  role: "CENTRE_STAFF" as const,
  orgId: "org-demo-chennai",
  centreId: DEMO_CENTRE.centreId,
  centreName: DEMO_CENTRE.name,
};

async function goodBlanketAvailable(): Promise<number> {
  mockStore.setActor(centreActor);
  const balances = await createMockProvider().getInventory(
    DEMO_CENTRE.centreId,
  );
  return (
    balances.find(
      (row) => row.itemType === "BLANKET" && row.condition === "GOOD",
    )?.availableQty ?? 0
  );
}

describe("VerifyDonationForm", () => {
  beforeEach(() => {
    mockStore.resetForTests();
    mockStore.setActor(centreActor);
  });

  it("blocks a verified quantity above the received quantity", async () => {
    const onVerified = vi.fn();
    render(<VerifyDonationForm donation={donation} onVerified={onVerified} />);

    fireEvent.change(screen.getByLabelText(/Verified quantity/i), {
      target: { value: "30" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Record verification/i }),
    );

    expect(
      await screen.findByText(/cannot exceed the received quantity/i),
    ).toBeInTheDocument();
    expect(onVerified).not.toHaveBeenCalled();
  });

  it("blocks verified and rejected quantities that do not add up", async () => {
    const onVerified = vi.fn();
    render(<VerifyDonationForm donation={donation} onVerified={onVerified} />);

    fireEvent.change(screen.getByLabelText(/Verified quantity/i), {
      target: { value: "20" },
    });
    fireEvent.change(screen.getByLabelText(/Rejected quantity/i), {
      target: { value: "4" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Record verification/i }),
    );

    expect(
      (await screen.findAllByText(/must add up to the received quantity/i))
        .length,
    ).toBeGreaterThan(0);
    expect(onVerified).not.toHaveBeenCalled();
  });

  it("does not offer damaged goods as acceptable stock", () => {
    render(<VerifyDonationForm donation={donation} onVerified={vi.fn()} />);
    expect(
      screen.queryByRole("option", { name: /Damaged/i }),
    ).not.toBeInTheDocument();
  });

  it("records a partial acceptance with accepted and rejected quantities", async () => {
    const onVerified = vi.fn();
    const availableBefore = await goodBlanketAvailable();
    mockStore.setActor(centreActor);
    render(<VerifyDonationForm donation={donation} onVerified={onVerified} />);

    fireEvent.change(screen.getByLabelText(/Verified quantity/i), {
      target: { value: "21" },
    });
    fireEvent.change(screen.getByLabelText(/Rejected quantity/i), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByLabelText(/Verification notes/i), {
      target: { value: "Four items rejected due to damage" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Record verification/i }),
    );

    await waitFor(() => expect(onVerified).toHaveBeenCalled());
    expect(
      await screen.findByText("Verification recorded"),
    ).toBeInTheDocument();
    expect(screen.getByText(/21 item\(s\) were accepted/i)).toBeInTheDocument();

    mockStore.setActor(centreActor);
    const updated = await createMockProvider().getDonation("don-1003");
    expect(updated.donation.verifiedQuantity).toBe(21);
    expect(updated.donation.rejectedQuantity).toBe(4);
    expect(updated.donation.status).toBe("AVAILABLE");
    expect(await goodBlanketAvailable()).toBe(availableBefore + 21);
  });

  it("records a full rejection without adding stock", async () => {
    const onVerified = vi.fn();
    const availableBefore = await goodBlanketAvailable();
    mockStore.setActor(centreActor);
    render(<VerifyDonationForm donation={donation} onVerified={onVerified} />);

    fireEvent.click(screen.getByLabelText(/Reject all items/i));
    fireEvent.click(
      screen.getByRole("button", { name: /Record verification/i }),
    );

    await waitFor(() => expect(onVerified).toHaveBeenCalled());
    expect(
      await screen.findByText(/The donation was rejected/i),
    ).toBeInTheDocument();

    mockStore.setActor(centreActor);
    const updated = await createMockProvider().getDonation("don-1003");
    expect(updated.donation.verifiedQuantity).toBe(0);
    expect(updated.donation.rejectedQuantity).toBe(25);
    expect(updated.donation.status).toBe("REJECTED");
    expect(await goodBlanketAvailable()).toBe(availableBefore);
  });
});
