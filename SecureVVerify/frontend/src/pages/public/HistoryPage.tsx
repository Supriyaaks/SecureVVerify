import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  ArrowUpDown,
  RotateCcw,
  Eye,
  Lock
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import type { VerificationResult } from '../../types';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/common/Button';
import { EmptyState } from '../../components/common/EmptyState';
import { formatDateTime } from '../../utils/formatters';

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [verifications] = useState<VerificationResult[]>(() =>
    StorageService.getVerifications()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const categories: { key: string; label: string }[] = [
    { key: 'ALL', label: 'All Categories' },
    { key: 'VALID', label: 'Active & Matched' },
    { key: 'REVOKED', label: 'Revoked' },
    { key: 'UNREGISTERED', label: 'Unregistered' },
    { key: 'SUSPICIOUS', label: 'Needs Review' },
    { key: 'INVALID_FORMAT', label: 'Format Error' }
  ];

  // Filtering and sorting
  const filteredRecords = useMemo(() => {
    return verifications
      .filter(item => {
        const matchesSearch =
          item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.inputNumberMasked.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.title.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesCategory =
          selectedCategory === 'ALL' || item.category === selectedCategory;

        return matchesSearch && matchesCategory;
      })
      .sort((a, b) => {
        const timeA = new Date(a.timestamp).getTime();
        const timeB = new Date(b.timestamp).getTime();
        return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
      });
  }, [verifications, searchQuery, selectedCategory, sortOrder]);

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSortOrder('newest');
  };

  return (
    <div className="space-y-6 py-2">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-[#243044]">
            Verification History
          </h1>
          <p className="text-xs sm:text-sm text-[#526174] mt-0.5">
            Log of public queries verified through zero-knowledge salted commitments.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Search className="w-3.5 h-3.5" />}
          onClick={() => navigate('/verify')}
        >
          New Verification
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center gap-3">
          {/* Search box */}
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by reference ID or masked plate (e.g. VER-2026 or KA 03)..."
              aria-label="Search verification history"
              className="w-full text-xs pl-9 pr-4 py-2.5 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A] transition-all"
            />
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
            {categories.map(cat => (
              <button
                key={cat.key}
                onClick={() => setSelectedCategory(cat.key)}
                className={`text-xs px-3.5 py-1.5 rounded-xl font-medium whitespace-nowrap transition-all focus:outline-none focus:ring-2 focus:ring-[#FFE58A] ${
                  selectedCategory === cat.key
                    ? 'bg-[#FFE58A] text-[#243044] border border-[#E8D450] shadow-xs'
                    : 'bg-[#FFF9E5] text-[#526174] hover:bg-[#F8E7A1] border border-[#E8DFC1]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Sort Order Toggle */}
          <button
            onClick={() => setSortOrder(prev => (prev === 'newest' ? 'oldest' : 'newest'))}
            aria-label={`Sort order: currently ${sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8DFC1] bg-[#FFF9E5] hover:bg-[#F8E7A1] text-xs font-medium text-[#243044] shrink-0 transition-colors focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}</span>
          </button>
        </div>

        {/* Active Filters Summary */}
        {(searchQuery || selectedCategory !== 'ALL') && (
          <div className="flex items-center justify-between pt-2 border-t border-[#E8DFC1] text-xs text-[#526174]">
            <span>
              Showing {filteredRecords.length} matching query results
            </span>
            <button
              onClick={handleClearFilters}
              className="text-[#243044] hover:underline flex items-center gap-1 font-medium focus:outline-none"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Verification Records Table */}
      {filteredRecords.length === 0 ? (
        <EmptyState
          title="No Verification Records Found"
          description={
            searchQuery || selectedCategory !== 'ALL'
              ? 'No verification queries match your active search terms or category filters.'
              : 'You have not performed any vehicle verifications yet. Click below to verify your first number plate.'
          }
          icon="search"
          actionLabel={searchQuery || selectedCategory !== 'ALL' ? 'Clear Filters' : 'Verify a Vehicle'}
          onAction={searchQuery || selectedCategory !== 'ALL' ? handleClearFilters : () => navigate('/verify')}
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-3xl border border-[#E8DFC1] bg-[#FFFFFF] shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FFF9E5] border-b border-[#E8DFC1] text-[#526174] uppercase tracking-wider font-semibold">
                  <th className="py-3.5 px-4">Reference</th>
                  <th className="py-3.5 px-4">Protected Identifier</th>
                  <th className="py-3.5 px-4">Result Status</th>
                  <th className="py-3.5 px-4">Classification</th>
                  <th className="py-3.5 px-4">Issuing RTO</th>
                  <th className="py-3.5 px-4">Query Timestamp</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC1]">
                {filteredRecords.map(item => (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter') navigate(`/result/${item.id}`);
                    }}
                    onClick={() => navigate(`/result/${item.id}`)}
                    className="hover:bg-[#FFF9E5]/50 transition-colors cursor-pointer group focus:bg-[#FFF9E5] focus:outline-none"
                  >
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-medium text-[#243044] group-hover:underline">
                        {item.id}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-sm tracking-wider text-[#243044] bg-[#FFF9E5] px-2.5 py-0.5 rounded-full border border-[#E8DFC1]">
                        {item.inputNumberMasked}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <StatusBadge status={item.category} size="sm" />
                    </td>

                    <td className="py-3.5 px-4 text-[#243044]">
                      {item.permittedDetails?.vehicleClass || '—'}
                    </td>

                    <td className="py-3.5 px-4 text-[#526174] max-w-xs truncate">
                      {item.permittedDetails?.issuingRto || '—'}
                    </td>

                    <td className="py-3.5 px-4 text-[#526174]">
                      {formatDateTime(item.timestamp)}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          navigate(`/result/${item.id}`);
                        }}
                        className="p-1.5 rounded-xl text-[#526174] hover:text-[#243044] hover:bg-[#FFF9E5] transition-colors focus:outline-none focus:ring-1 focus:ring-[#FFE58A]"
                        title="View Report"
                        aria-label={`View report for verification reference ${item.id}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="md:hidden space-y-3">
            {filteredRecords.map(item => (
              <div
                key={item.id}
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter') navigate(`/result/${item.id}`);
                }}
                onClick={() => navigate(`/result/${item.id}`)}
                className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-4 shadow-xs space-y-3 cursor-pointer hover:border-[#D7BFA8] transition-all focus:outline-none focus:ring-2 focus:ring-[#FFE58A]"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-xs text-[#243044] font-semibold">
                      {item.id}
                    </span>
                    <div className="mt-1">
                      <span className="font-mono font-bold text-sm text-[#243044] bg-[#FFF9E5] px-2.5 py-0.5 rounded-full border border-[#E8DFC1]">
                        {item.inputNumberMasked}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={item.category} size="sm" />
                </div>

                <div className="text-xs text-[#526174] pt-1 border-t border-[#E8DFC1]/60 flex items-center justify-between">
                  <span>{formatDateTime(item.timestamp)}</span>
                  <span className="font-medium text-[#243044] flex items-center gap-1">
                    <span>Details</span>
                    <Eye className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Storage and Privacy Explanation Callout */}
      <div className="p-4 rounded-3xl bg-[#FFF9E5]/80 border border-[#E8DFC1] text-xs text-[#526174] flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-[#4A8EB8] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#243044]">Storage notice:</strong> In demo mode, verification records are persisted within the current browser session. In production, verifier queries retrieve authorized public metadata directly from the verification service. Citizen personal information and raw images are never retained.
        </p>
      </div>
    </div>
  );
};
