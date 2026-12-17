"use client";

import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ListFooter } from "@/components/ui/DetailList";
import { SelectField, TextField } from "@/components/ui/Field";
import { ErrorState, LoadingState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, Td, Th } from "@/components/ui/Table";
import { useAuth } from "@/lib/auth/AuthContext";
import { getDataProvider, isMockDataSource } from "@/lib/data";
import { AUDIT_OUTCOME, ROLE_LABELS } from "@/lib/domain/status";
import { usePaginatedResource } from "@/lib/hooks/useResource";
import type { AuditEvent } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

const ENTITY_TYPES = [
  "ALL",
  "DONATION",
  "REQUEST",
  "ALLOCATION",
  "TASK",
  "ORGANISATION",
  "INVENTORY",
];

export default function AuditHistoryPage() {
  const { session } = useAuth();
  const [entityType, setEntityType] = useState("ALL");
  const [action, setAction] = useState("");
  const [appliedAction, setAppliedAction] = useState("");

  const { items, error, loading, loadingMore, hasMore, loadMore, reload } =
    usePaginatedResource<AuditEvent>(
      (nextToken) =>
        getDataProvider().listAuditEvents({
          pageSize: 20,
          ...(entityType !== "ALL" ? { entityType } : {}),
          ...(appliedAction ? { action: appliedAction } : {}),
          ...(nextToken ? { nextToken } : {}),
        }),
      [session?.userId, entityType, appliedAction],
    );

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedAction(action.trim());
  };

  return (
    <>
      <PageHeader
        eyebrow="Audit history"
        title="Platform audit events"
        description="Sensitive actions are recorded with the actor, role, scope, outcome, reason, and request ID. Audit records are append-only for application users."
      />

      {!isMockDataSource() ? (
        <Alert tone="info" title="Audit endpoint in the contract">
          GET /v1/admin/audit-events is documented. Query parameter names for
          filters should be confirmed with the backend team.
        </Alert>
      ) : null}

      <Card className="p-4 sm:p-5">
        <form
          onSubmit={onSearch}
          className="grid gap-4 sm:grid-cols-[0.35fr_0.45fr_auto] sm:items-end"
        >
          <SelectField
            label="Entity type"
            name="entityType"
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
          >
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {type === "ALL"
                  ? "All entities"
                  : type.charAt(0) + type.slice(1).toLowerCase()}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Action contains"
            name="action"
            placeholder="e.g. VERIFIED"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          />
          <Button type="submit">
            <Search aria-hidden className="size-4" />
            Apply filters
          </Button>
        </form>
      </Card>

      {loading ? (
        <LoadingState label="Loading audit events…" />
      ) : error && items.length === 0 ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card>
          <Table
            caption="Audit events"
            head={
              <>
                <Th>Recorded</Th>
                <Th>Action</Th>
                <Th>Entity</Th>
                <Th>Actor</Th>
                <Th>Scope</Th>
                <Th>Outcome</Th>
                <Th>Request ID</Th>
              </>
            }
          >
            {items.map((event) => {
              const outcome = AUDIT_OUTCOME[event.outcome];
              return (
                <tr key={event.eventId}>
                  <Td className="whitespace-nowrap text-xs">
                    {formatDateTime(event.createdAt)}
                  </Td>
                  <Td>
                    <span className="font-semibold text-forest-900">
                      {event.action.replaceAll("_", " ").toLowerCase()}
                    </span>
                    {event.reason ? (
                      <span className="mt-0.5 block text-xs text-ink-500">
                        {event.reason}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="font-mono text-xs">
                    {event.entityType}
                    <span className="block text-ink-500">{event.entityId}</span>
                  </Td>
                  <Td>
                    {event.actorName}
                    <span className="block text-xs text-ink-500">
                      {ROLE_LABELS[event.actorRole]}
                    </span>
                  </Td>
                  <Td>{event.orgScope ?? "—"}</Td>
                  <Td>
                    <StatusBadge label={outcome.label} tone={outcome.tone} />
                  </Td>
                  <Td className="font-mono text-xs">{event.requestId}</Td>
                </tr>
              );
            })}
          </Table>
          {items.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-ink-500 sm:px-6">
              No audit events match these filters.
            </p>
          ) : null}
          {error ? (
            <div className="px-5 pb-4 sm:px-6">
              <ErrorState
                error={error}
                title="Could not load more events"
                onRetry={loadMore}
              />
            </div>
          ) : null}
          {items.length > 0 ? (
            <ListFooter
              count={items.length}
              itemLabel="event"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          ) : null}
        </Card>
      )}
    </>
  );
}
