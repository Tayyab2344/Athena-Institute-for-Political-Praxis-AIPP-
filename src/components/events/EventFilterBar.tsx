"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X, Calendar, Clock, MapPin, Video } from "lucide-react";

const FORMAT_OPTIONS = [
  { label: "All Formats", value: "ALL" },
  { label: "In-Person", value: "IN_PERSON" },
  { label: "Virtual", value: "VIRTUAL" },
  { label: "Hybrid", value: "HYBRID" }
];

const TAB_OPTIONS = [
  { label: "Upcoming Convenings", value: "upcoming" },
  { label: "All Convenings", value: "all" },
  { label: "Past Archive", value: "past" }
];

export default function EventFilterBar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const currentTab = searchParams.get("tab") || "upcoming";
  const currentFormat = searchParams.get("format") || "ALL";
  const currentSearch = searchParams.get("search") || "";

  const [searchInput, setSearchInput] = useState(currentSearch);

  const updateFilters = (newParams: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");

    Object.entries(newParams).forEach(([key, val]) => {
      if (!val || val === "ALL" || (key === "tab" && val === "upcoming")) {
        if (key === "tab" && val !== "upcoming" && val !== null) {
          params.set(key, val);
        } else {
          params.delete(key);
        }
      } else {
        params.set(key, val);
      }
    });

    startTransition(() => {
      const queryString = params.toString();
      router.push(`/events${queryString ? `?${queryString}` : ""}`);
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilters({ search: searchInput.trim() });
  };

  const handleClearSearch = () => {
    setSearchInput("");
    updateFilters({ search: null });
  };

  const handleClearAll = () => {
    setSearchInput("");
    startTransition(() => {
      router.push("/events");
    });
  };

  const hasActiveFilters = currentTab !== "upcoming" || currentFormat !== "ALL" || currentSearch;

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-2xl sm:rounded-full border border-[#D9DEE2] shadow-2xs max-w-full">
            {TAB_OPTIONS.map((tab) => {
              const isActive = currentTab === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => updateFilters({ tab: tab.value })}
                  className={`min-h-[44px] sm:min-h-9 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#0D2C49] text-white shadow-xs"
                      : "text-[#243748] hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-2xl sm:rounded-full border border-[#D9DEE2] shadow-2xs max-w-full">
            {FORMAT_OPTIONS.map((fmt) => {
              const isActive = currentFormat === fmt.value;
              return (
                <button
                  key={fmt.value}
                  type="button"
                  onClick={() => updateFilters({ format: fmt.value })}
                  className={`min-h-[44px] sm:min-h-9 px-3.5 py-1.5 rounded-full text-xs font-sans font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#B09C4B] text-[#081D2E] shadow-xs"
                      : "text-[#243748] hover:bg-slate-100"
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-full lg:w-auto min-w-0 lg:min-w-[280px]">
          <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search convenings, cities..."
            className="w-full min-h-[44px] sm:min-h-10 pl-9 pr-8 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-full focus:outline-hidden focus:border-[#B09C4B] transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D9DEE2]/60 text-xs font-sans text-[#64717C] min-w-0">
          <span>Filtered by:</span>
          {currentTab !== "upcoming" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] font-medium">
              View: {currentTab === "past" ? "Past Archive" : "All Convenings"}
              <button
                type="button"
                onClick={() => updateFilters({ tab: null })}
                className="hover:text-black cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
          {currentFormat !== "ALL" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] font-medium">
              Format: {currentFormat.replace("_", " ")}
              <button
                type="button"
                onClick={() => updateFilters({ format: null })}
                className="hover:text-black cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
          {currentSearch && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] font-medium">
              Keyword: &quot;{currentSearch}&quot;
              <button
                type="button"
                onClick={handleClearSearch}
                className="hover:text-black cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs text-[#B09C4B] hover:underline ml-auto font-medium cursor-pointer"
          >
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );
}

