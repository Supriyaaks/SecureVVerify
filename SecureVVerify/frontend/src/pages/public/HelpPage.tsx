import React, { useState, useMemo } from 'react';
import { Search, ChevronDown, ChevronUp, HelpCircle } from 'lucide-react';
import { FAQ_ITEMS } from '../../data/mockData';
import { Button } from '../../components/common/Button';
import { useNavigate } from 'react-router-dom';

export const HelpPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [openIndex, setOpenIndex] = useState<number | null>(0); // First item open by default

  const categories = ['ALL', 'Verification', 'Status & Results', 'Privacy', 'Privacy & Blockchain', 'Troubleshooting', 'General'];

  const filteredItems = useMemo(() => {
    return FAQ_ITEMS.filter(item => {
      const matchesSearch =
        item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.answer.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = selectedCategory === 'ALL' || item.category === selectedCategory;

      return matchesSearch && matchesCat;
    });
  }, [searchQuery, selectedCategory]);

  const toggleAccordion = (idx: number) => {
    setOpenIndex(prev => (prev === idx ? null : idx));
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto py-2">
      {/* Title */}
      <div>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#243044]">
          Help & Frequently Asked Questions
        </h1>
        <p className="text-xs sm:text-sm text-[#526174] mt-1 max-w-2xl leading-relaxed">
          Detailed explanations of verification workflows, image guidelines, privacy guarantees, and project architectural boundaries.
        </p>
      </div>

      {/* Search and Category Filter */}
      <div className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-5 shadow-xs space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#526174] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search questions (e.g. blurry, privacy, blockchain, unregistered)..."
            className="w-full text-xs pl-9 pr-4 py-3 rounded-2xl border border-[#E8DFC1] bg-[#FFF9E5]/50 text-[#243044] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FFE58A] transition-all"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`text-xs px-3.5 py-1.5 rounded-xl font-medium whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-[#FFE58A] text-[#243044] border border-[#E8D450] shadow-xs'
                  : 'bg-[#FFF9E5] text-[#526174] hover:bg-[#F8E7A1] border border-[#E8DFC1]'
              }`}
            >
              {cat === 'ALL' ? 'All Questions' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* FAQ Accordion List */}
      <div className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="text-center py-12 bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] p-6 shadow-xs">
            <HelpCircle className="w-8 h-8 text-[#526174] mx-auto mb-2" />
            <p className="text-sm font-serif font-semibold text-[#243044]">
              No questions found
            </p>
            <p className="text-xs text-[#526174] mt-1">
              Try adjusting your search query or switching categories.
            </p>
          </div>
        ) : (
          filteredItems.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={idx}
                className="bg-[#FFFFFF] rounded-3xl border border-[#E8DFC1] overflow-hidden transition-all duration-200 shadow-2xs hover:shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleAccordion(idx)}
                  className="w-full p-5 text-left flex items-start justify-between gap-4 hover:bg-[#FFF9E5]/40 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#FFF9E5] border border-[#E8DFC1] text-[#243044] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      ?
                    </span>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[#526174] block mb-0.5">
                        {item.category}
                      </span>
                      <h3 className="font-serif font-semibold text-sm sm:text-base text-[#243044]">
                        {item.question}
                      </h3>
                    </div>
                  </div>

                  <div className="p-1 rounded-lg text-[#526174] shrink-0 mt-1">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-2 text-xs text-[#526174] border-t border-[#E8DFC1]/60 bg-[#FFF9E5]/20 leading-relaxed pl-14">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Evaluator Support Box */}
      <div className="bg-gradient-to-r from-[#FFF9E5] via-[#F8E7A1]/50 to-[#FFF1A8]/40 rounded-3xl border border-[#E8DFC1] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <h3 className="text-base font-serif font-bold text-[#243044]">
            Need to test specific verification scenarios?
          </h3>
          <p className="text-xs text-[#526174] mt-0.5 max-w-md leading-relaxed">
            Use the evaluator presets on the verification screen to test valid, revoked, unmatched, suspicious, and OCR failure workflows with 1 click.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => navigate('/verify')}
        >
          Open Verification Testbed
        </Button>
      </div>
    </div>
  );
};
