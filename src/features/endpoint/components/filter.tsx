import { type ChangeEvent, type ReactNode, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  useEndpointContext,
  useEndpointDetailContext,
} from "@/features/endpoint/context";

const signatures = [
  { value: "valid", label: "Valid" },
  { value: "invalid", label: "Invalid" },
  { value: "missing", label: "Missing" },
] as const;
const forwardStatuses = [
  { value: "not_forwarded", label: "Not forwarded" },
  { value: "pending", label: "Pending" },
  { value: "running", label: "Running" },
  { value: "succeeded", label: "Succeeded" },
  { value: "failed", label: "Failed" },
] as const;

const FilterSelect = ({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  change: (value: string) => void;
}): ReactNode => (
  <label className="grid gap-1.5 text-sm">
    <span className="font-medium">{label}</span>
    <select
      className="border-input bg-background focus-visible:ring-ring min-h-11 rounded-lg border px-3 py-2 text-sm focus-visible:ring-2"
      value={value}
      onChange={(event: ChangeEvent<HTMLSelectElement>): void =>
        change(event.currentTarget.value)
      }
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

const SearchFilters = ({
  label,
  value,
  maxLength,
  setSearch,
  reset,
  active,
  children,
}: {
  label: string;
  value: string;
  maxLength: number;
  setSearch: (value: string) => void;
  reset: () => void;
  active: boolean;
  children?: ReactNode;
}): ReactNode => {
  // The unsent input draft is local interaction state, not another fetched value.
  const [draft, setDraft] = useState({
    source: value,
    text: value,
    pending: false,
  });
  const text = draft.source === value ? draft.text : value;

  const clear = (): void => {
    setDraft({ source: value, text: "", pending: false });
    reset();
  };

  // Own only the browser timer lifecycle; committed filters remain in the URL.
  useEffect(() => {
    if (!draft.pending || draft.source !== value) {
      return;
    }
    const timer = setTimeout((): void => setSearch(draft.text.trim()), 500);
    return (): void => clearTimeout(timer);
  }, [draft, value, setSearch]);

  return (
    <div className="bg-card flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:flex-wrap sm:items-end sm:p-4">
      <label className="grid min-w-0 flex-1 gap-1.5 text-sm sm:min-w-56">
        <span className="font-medium">{label}</span>
        <Input
          type="search"
          className="min-h-11"
          maxLength={maxLength}
          value={text}
          onChange={(event: ChangeEvent<HTMLInputElement>): void => {
            setDraft({
              source: value,
              text: event.currentTarget.value,
              pending: true,
            });
          }}
        />
      </label>
      {children}
      {active || text ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 sm:min-h-9"
          onClick={clear}
        >
          Reset filters
        </Button>
      ) : null}
    </div>
  );
};

export const EndpointFilter = (): ReactNode => {
  const { searchParams, setFilters } = useEndpointContext();
  return (
    <SearchFilters
      label="Search endpoints"
      value={searchParams.q ?? ""}
      maxLength={120}
      active={Boolean(searchParams.q)}
      setSearch={(q: string): void => setFilters({ q: q || undefined })}
      reset={(): void => setFilters({ q: undefined })}
    />
  );
};

export const DeliveryFilters = (): ReactNode => {
  const { searchParams, setFilters, resetFilters } = useEndpointDetailContext();
  return (
    <SearchFilters
      label="Search deliveries"
      value={searchParams.q ?? ""}
      maxLength={200}
      active={Boolean(
        searchParams.q ||
        searchParams.signatureStatus ||
        searchParams.forwardStatus,
      )}
      setSearch={(q: string): void => setFilters({ q: q || undefined })}
      reset={resetFilters}
    >
      <FilterSelect
        label="Signature status"
        value={searchParams.signatureStatus ?? ""}
        options={[{ value: "", label: "All signatures" }, ...signatures]}
        change={(value: string): void =>
          setFilters({
            signatureStatus: signatures.find((option) => option.value === value)
              ?.value,
          })
        }
      />
      <FilterSelect
        label="Forward status"
        value={searchParams.forwardStatus ?? ""}
        options={[{ value: "", label: "All forwarding" }, ...forwardStatuses]}
        change={(value: string): void =>
          setFilters({
            forwardStatus: forwardStatuses.find(
              (option) => option.value === value,
            )?.value,
          })
        }
      />
      <FilterSelect
        label="Per page"
        value={String(searchParams.limit)}
        options={[10, 20, 50, 100].map((limit: number) => ({
          value: String(limit),
          label: String(limit),
        }))}
        change={(value: string): void => setFilters({ limit: Number(value) })}
      />
    </SearchFilters>
  );
};
