"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X, Filter } from "lucide-react";

interface PerspectiveFilterBarProps {
  availableTags?: { id: string; name: string; slug: string }[];
}

const TYPE_TABS = [
  { label: "All Analysis", value: "ALL" },
  { label: "Commentary", value: "COMMENTARY" },
  { label: "Policy Briefs", value: "POLICY_BRIEF" },
  { label: "Expert Perspectives", value: "EXPERT_PERSPECTIVE" },
  { label: "Institutional", value: "INSTITUTIONAL_STATEMENT" },
  { label: "Dispatches", value: "BLOG_POST" }
];

export default function PerspectiveFilterBar({ availableTags = [] }: PerspectiveFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const currentType = searchParams.get("type") || "ALL";
  const currentTag = searchParams.get("tag") || "";
  const currentSearch = searchParams.get("search") || "";

  const [searchInput, setSearchInput] = useState(currentSearch);

  const updateFilters = (newParams: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");

    Object.entries(newParams).forEach(([key, val]) => {
      if (!val || val === "ALL") {
        params.delete(key);
      } else {
        params.set(key, val);
      }
    });

    startTransition(() => {
      const queryString = params.toString();
      router.push(`/perspectives${queryString ? `?${queryString}` : ""}`);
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
      router.push("/perspectives");
    });
  };

  const hasActiveFilters = currentType !== "ALL" || currentTag || currentSearch;

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 md:pb-0 scrollbar-none">
          {TYPE_TABS.map((tab) => {
            const isActive = currentType === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => updateFilters({ type: tab.value })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-sans font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? "bg-[#0D2C49] text-white shadow-xs"
                    : "bg-[#F7F7F7] text-[#243748] hover:bg-[#D9DEE2]/60"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative min-w-[240px] sm:min-w-[280px]">
          <Search className="w-4 h-4 text-[#64717C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search analysis..."
            className="w-full pl-9 pr-8 py-1.5 text-xs font-sans bg-white border border-[#D9DEE2] rounded-full focus:outline-hidden focus:border-[#B09C4B] transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64717C] hover:text-[#081D2E]"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {(availableTags.length > 0 || hasActiveFilters) && (
        <div className="pt-3 border-t border-[#D9DEE2]/60 flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 text-[#64717C] mr-1 text-[11px] font-medium">
              <Filter className="w-3 h-3 text-[#B09C4B]" /> Topics:
            </span>
            {availableTags.slice(0, 8).map((tag) => {
              const isTagActive = currentTag === tag.slug;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => updateFilters({ tag: isTagActive ? null : tag.slug })}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] transition-colors ${
                    isTagActive
                      ? "bg-[#B09C4B] text-[#081D2E] font-semibold"
                      : "bg-white border border-[#D9DEE2] text-[#64717C] hover:border-[#B09C4B]"
                  }`}
                >
                  #{tag.name}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs text-[#0D2C49] hover:underline font-medium"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

