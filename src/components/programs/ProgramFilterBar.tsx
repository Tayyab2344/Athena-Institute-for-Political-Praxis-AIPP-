"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";

interface ProgramFilterBarProps {
  availableCategories?: string[];
}

export default function ProgramFilterBar({ availableCategories = [] }: ProgramFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const currentCategory = searchParams.get("category") || "ALL";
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
      router.push(`/programs${queryString ? `?${queryString}` : ""}`);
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
      router.push("/programs");
    });
  };

  const hasActiveFilters = currentCategory !== "ALL" || currentSearch;

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 md:pb-0 scrollbar-none">
          <button
            type="button"
            onClick={() => updateFilters({ category: "ALL" })}
            className={`min-h-[44px] sm:min-h-9 px-4 py-1.5 rounded-full text-xs font-sans font-medium whitespace-nowrap transition-colors cursor-pointer ${
              currentCategory === "ALL"
                ? "bg-[#0D2C49] text-white shadow-xs"
                : "bg-white text-[#243748] border border-[#D9DEE2] hover:bg-[#D9DEE2]/60"
            }`}
          >
            All Tracks
          </button>

          {availableCategories.map((cat) => {
            const isActive = currentCategory.toLowerCase() === cat.toLowerCase();
            return (
              <button
                key={cat}
                type="button"
                onClick={() => updateFilters({ category: cat })}
                className={`min-h-[44px] sm:min-h-9 px-4 py-1.5 rounded-full text-xs font-sans font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#0D2C49] text-white shadow-xs"
                    : "bg-white text-[#243748] border border-[#D9DEE2] hover:bg-[#D9DEE2]/60"
                }`}
              >
                {cat}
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
            placeholder="Search programs..."
            className="w-full min-h-[44px] sm:min-h-10 pl-9 pr-8 py-2 text-xs font-sans bg-white border border-[#D9DEE2] rounded-full focus:outline-hidden focus:border-[#B09C4B] transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {hasActiveFilters && (
        <div className="flex items-center gap-2 pt-2 border-t border-[#D9DEE2]/60 text-xs font-sans text-[#64717C]">
          <span>Filtered by:</span>
          {currentCategory !== "ALL" && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0D2C49]/10 text-[#0D2C49] font-medium">
              Category: {currentCategory}
              <button
                type="button"
                onClick={() => updateFilters({ category: null })}
                className="hover:text-black"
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
                className="hover:text-black"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs text-[#B09C4B] hover:underline ml-auto font-medium"
          >
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );
}

