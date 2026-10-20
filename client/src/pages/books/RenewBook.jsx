// ==================================================================================
// 👤 MEMBER 5: RENEW BOOK
// WHAT DOES THIS FILE DO?
// This page handles renewing borrowed books to extend their return deadline.
// - Supports scanning book ISBNs, barcodes, or book IDs via physical scanner or typing.
// - Supports searching by member name or member ID.
// - Automatically matches scanned ISBNs to active borrowing transactions.
// - Shows borrower details and active borrowed books with one-click renewal.
// ==================================================================================
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../api/axios';
import DashboardLayout from '../../components/layout/DashboardLayout';

export default function RenewBook() {
  const { token } = useAuth();
  const searchInputRef = useRef(null);

  // Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [matchingBooks, setMatchingBooks] = useState([]);
  const [matchingMembers, setMatchingMembers] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);

  // Selected state
  const [selectedMember, setSelectedMember] = useState(null);
  const [highlightedBookId, setHighlightedBookId] = useState(null);

  // Active Borrows state
  const [activeBorrows, setActiveBorrows] = useState([]);
  const [loadingBorrows, setLoadingBorrows] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Renewal Modal state
  const [showRenewModal, setShowRenewModal] = useState(false);
  const [selectedBorrow, setSelectedBorrow] = useState(null);
  const [newDueDate, setNewDueDate] = useState('');

  // Cached data for ultra-fast local lookups
  const [allUsers, setAllUsers] = useState([]);
  const [allActiveTransactions, setAllActiveTransactions] = useState([]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // 1. Initial Data Fetch: Users + Active/Overdue Transactions
  const fetchAllData = async () => {
    try {
      const [usersRes, activeTxRes, overdueTxRes] = await Promise.all([
        api.get('/users', { headers: { Authorization: `Bearer ${token}` } }),
        api.get('/library/transactions?status=active&limit=10000', { headers: { Authorization: `Bearer ${token}` } }),
        api.get('/library/transactions?status=overdue&limit=10000', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      
      setAllUsers((usersRes.data.users || []).filter((u) => u.role !== 'librarian'));
      
      const activeList = activeTxRes.data?.transactions || [];
      const overdueList = overdueTxRes.data?.transactions || [];
      setAllActiveTransactions([...activeList, ...overdueList]);
    } catch (err) {
      console.error('Error fetching initial data:', err);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [token]);

  // 2. Auto-Focus Search Bar on Page Load
  useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, []);

  // 3. Global Barcode Scanner Listener:
  // If a librarian scans with a barcode scanner gun anywhere on the screen,
  // automatically focus the search bar so characters aren't missed!
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if (showRenewModal) return;
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) {
        return;
      }
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [showRenewModal]);

  // 4. Live Filtering for Suggestions (Instant Response)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setMatchingBooks([]);
      setMatchingMembers([]);
      setShowSuggestions(false);
      return;
    }

    const cleanQ = q.replace(/[-\s]/g, '').toLowerCase();
    const lowerQ = q.toLowerCase();
    const upperQ = q.toUpperCase();

    // A. Match Active Borrowed Books (by ISBN, Book ID, or Title)
    const matchedTxs = allActiveTransactions.filter((tx) => {
      if (!tx.book) return false;
      const isbnClean = (tx.book.isbn || '').replace(/[-\s]/g, '').toLowerCase();
      const bookId = (tx.book.bookId || '').toUpperCase();
      const title = (tx.book.title || '').toLowerCase();
      return (
        isbnClean.includes(cleanQ) ||
        bookId.includes(upperQ) ||
        title.includes(lowerQ)
      );
    });

    // Deduplicate books by book ID
    const seenBooks = new Set();
    const uniqueBookTxs = [];
    for (const tx of matchedTxs) {
      if (tx.book?._id && !seenBooks.has(tx.book._id)) {
        seenBooks.add(tx.book._id);
        uniqueBookTxs.push(tx);
      }
    }
    setMatchingBooks(uniqueBookTxs.slice(0, 5));

    // B. Match Members (by Name, Member ID, or Email)
    const filteredUsers = allUsers.filter((u) => {
      const memberId = (u.memberId || '').toUpperCase();
      const name = (u.name || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      return (
        memberId.includes(upperQ) ||
        name.includes(lowerQ) ||
        email.includes(lowerQ)
      );
    });
    setMatchingMembers(filteredUsers.slice(0, 5));
    setShowSuggestions(true);
  }, [searchQuery, allActiveTransactions, allUsers]);

  // 5. Select Member & Fetch their Active Borrows
  const handleSelectMember = async (member, autoOpenBookId = null) => {
    setSelectedMember(member);
    setShowSuggestions(false);
    setSearchQuery(member.name);
    setError('');
    setLoadingBorrows(true);

    try {
      const res = await api.get(`/library/transactions?userId=${member._id}&limit=1000`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const active = (res.data.transactions || []).filter((t) => !t.returnDate);
      setActiveBorrows(active);

      // If an autoOpenBookId was passed (e.g. from an ISBN scan), highlight it & open renew modal
      if (autoOpenBookId) {
        setHighlightedBookId(autoOpenBookId);
        const targetBorrow = active.find(
          (b) =>
            b.book &&
            (b.book._id === autoOpenBookId ||
              b.book.isbn === autoOpenBookId ||
              b.book.bookId === autoOpenBookId)
        );
        if (targetBorrow) {
          openRenewModal(targetBorrow);
        }
      }
    } catch (err) {
      console.error('Error fetching member borrows:', err);
      setError('Failed to fetch active borrowing history for this user.');
    } finally {
      setLoadingBorrows(false);
    }
  };

  // 6. Direct Selection from Book Suggestion
  const handleSelectBookSuggestion = async (tx) => {
    if (!tx || !tx.user || !tx.book) return;
    showToast(`Loaded "${tx.book.title}" borrowed by ${tx.user.name}`, 'success');
    await handleSelectMember(tx.user, tx.book._id);
  };

  // 7. Execute Full Search (Triggered on Enter or Scanner Submit)
  const handleSearchSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;

    setSearching(true);
    setError('');
    setShowSuggestions(false);

    try {
      const cleanQ = query.replace(/[-\s]/g, '').toLowerCase();
      const upperQ = query.toUpperCase();

      // Step 1: Check cached active transactions (Fastest, instant match)
      const matchedTx = allActiveTransactions.find((tx) => {
        if (!tx.book) return false;
        const isbnClean = (tx.book.isbn || '').replace(/[-\s]/g, '').toLowerCase();
        const bookIdUpper = (tx.book.bookId || '').toUpperCase();
        const titleLower = (tx.book.title || '').toLowerCase();
        const memberIdUpper = (tx.user?.memberId || '').toUpperCase();
        return (
          (isbnClean && (isbnClean === cleanQ || isbnClean.includes(cleanQ))) ||
          (bookIdUpper && bookIdUpper === upperQ) ||
          (memberIdUpper && memberIdUpper === upperQ) ||
          (titleLower && titleLower === query.toLowerCase())
        );
      });

      if (matchedTx && matchedTx.user && matchedTx.book) {
        await handleSelectMember(matchedTx.user, matchedTx.book._id);
        showToast(`Found: "${matchedTx.book.title}" (Borrower: ${matchedTx.user.name})`, 'success');
        setSearching(false);
        return;
      }

      // Step 2: Query Backend Quick-Lookup Endpoint (handles ISBNs, IDs, & DB lookups)
      const res = await api.get(`/library/quick-lookup/${encodeURIComponent(query)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.data.type === 'book') {
        const book = res.data.book;
        const activeTxs = res.data.activeTransactions || [];
        if (activeTxs.length > 0) {
          const tx = activeTxs[0];
          await handleSelectMember(tx.user, book._id);
          showToast(`Found: "${book.title}" (Borrower: ${tx.user.name})`, 'success');
        } else {
          const msg = `Book "${book.title}" is in the library catalog, but is not currently borrowed.`;
          setError(msg);
          showToast(msg, 'error');
        }
      } else if (res.data.type === 'member') {
        const member = res.data.member;
        await handleSelectMember(member);
        showToast(`Found Member: ${member.name}`, 'success');
      } else if (res.data.type === 'search_results') {
        const txs = res.data.activeTransactions || [];
        const mems = res.data.members || [];
        if (txs.length === 1) {
          await handleSelectMember(txs[0].user, txs[0].book._id);
          showToast(`Found: "${txs[0].book.title}" (Borrower: ${txs[0].user.name})`, 'success');
        } else if (mems.length === 1 && txs.length === 0) {
          await handleSelectMember(mems[0]);
          showToast(`Found Member: ${mems[0].name}`, 'success');
        } else if (txs.length > 0 || mems.length > 0) {
          setShowSuggestions(true);
        } else {
          const msg = `No borrowed book or member found for "${query}".`;
          setError(msg);
          showToast(msg, 'error');
        }
      }
    } catch (err) {
      console.warn('Search lookup failed:', err);
      const errMsg = err.response?.data?.message || `No active borrow or member found for "${query}".`;
      setError(errMsg);
      showToast(errMsg, 'error');
    } finally {
      setSearching(false);
    }
  };

  // 8. Open Renewal Modal
  const openRenewModal = (borrow) => {
    setSelectedBorrow(borrow);
    // Set default new due date to 14 days from current due date or today, whichever is later
    const baseDate = new Date(borrow.dueDate) > new Date() ? new Date(borrow.dueDate) : new Date();
    const futureDate = new Date(baseDate.getTime() + 14 * 24 * 60 * 60 * 1000);
    setNewDueDate(futureDate.toISOString().split('T')[0]);
    setShowRenewModal(true);
  };

  // 9. Execute Renewal API Call
  const executeRenewal = async () => {
    if (!selectedMember || !selectedBorrow || !newDueDate) return;
    setSaving(true);
    setError('');

    try {
      const res = await api.post(
        '/library/renew',
        {
          userId: selectedMember._id,
          bookId: selectedBorrow.book._id,
          newDueDate: newDueDate,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      showToast(`Successfully renewed "${selectedBorrow.book.title}"!`, 'success');
      setShowRenewModal(false);

      // Refresh data
      await fetchAllData();
      if (selectedMember) {
        const freshRes = await api.get(`/library/transactions?userId=${selectedMember._id}&limit=1000`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const active = (freshRes.data.transactions || []).filter((t) => !t.returnDate);
        setActiveBorrows(active);
      }
    } catch (err) {
      console.error('Renewal request failed:', err);
      const errMsg = err.response?.data?.message || 'Failed to renew book. Please try again.';
      setError(errMsg);
      showToast(errMsg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const clearSelection = () => {
    setSelectedMember(null);
    setSearchQuery('');
    setActiveBorrows([]);
    setHighlightedBookId(null);
    setError('');
    setShowSuggestions(false);
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  };

  const getRoleBadgeClass = (role) => {
    const classes = {
      student: 'bg-green-100 text-green-800 border-green-300',
      teacher: 'bg-blue-100 text-blue-800 border-blue-300',
      librarian: 'bg-purple-100 text-purple-800 border-purple-300',
    };
    return classes[role] || 'bg-gray-100 text-gray-800 border-gray-300';
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const year = d.getFullYear();
    return `${month}/${day}/${year}`;
  };

  return (
    <DashboardLayout>
      <div className="p-2 max-w-6xl mx-auto space-y-6">
        {/* Top Header Banner with Live Scanner Status */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 rounded-2xl shadow-2xs border border-slate-200/80">
          <div>
            <h1 className="text-lg font-extrabold text-[#4C0000] flex items-center gap-2">
              <span className="material-symbols-outlined text-[#9E0D0D]">autorenew</span>
              Renew Borrowed Books
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Scan book ISBN / barcode or lookup student to extend return deadline
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="material-symbols-outlined text-[15px]">barcode_scanner</span>
              Barcode Scanner Ready
            </span>

            {selectedMember && (
              <button
                onClick={clearSelection}
                className="px-3 py-1 rounded-full text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">refresh</span>
                New Search
              </button>
            )}
          </div>
        </div>

        {/* Outer Split Pane Layout */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {/* Left Column: Smart Universal Search Card */}
          <div className="bg-white rounded-2xl shadow-2xs border border-slate-200/80 p-6 md:col-span-1 flex flex-col h-full space-y-4">
            <h3
              className="text-xs font-bold uppercase tracking-wider select-none flex items-center justify-between border-b border-slate-100 pb-3"
              style={{ color: '#881337' }}
            >
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px]">qr_code_scanner</span>
                Scan or Search
              </span>
              <span className="text-[10px] lowercase text-slate-400 font-semibold">press enter to search</span>
            </h3>

            {/* Smart Search / Barcode Input Form */}
            <form onSubmit={handleSearchSubmit} className="relative">
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined absolute left-3 text-slate-400 pointer-events-none"
                  style={{ fontSize: 18 }}
                >
                  {searching ? 'sync' : 'search'}
                </span>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (selectedMember && e.target.value !== selectedMember.name) {
                      setSelectedMember(null);
                      setActiveBorrows([]);
                      setHighlightedBookId(null);
                    }
                  }}
                  onFocus={() => {
                    if (searchQuery.trim()) setShowSuggestions(true);
                  }}
                  placeholder="Scan ISBN, Barcode or Member ID..."
                  className="w-full pl-9 pr-14 py-2.5 text-xs font-semibold rounded-xl outline-none border border-slate-200 focus:border-[#9E0D0D] focus:ring-4 focus:ring-[#9E0D0D]/10 transition-all bg-white shadow-2xs"
                />

                <div className="absolute right-2 flex items-center gap-1">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setShowSuggestions(false);
                        searchInputRef.current?.focus();
                      }}
                      className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={searching || !searchQuery.trim()}
                    className="p-1 rounded-lg text-white bg-[#881337] hover:bg-[#9E0D0D] transition-colors disabled:opacity-40 cursor-pointer"
                    title="Search"
                  >
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                  </button>
                </div>
              </div>

              {/* Suggestions Dropdown (Both Books & Members) */}
              {showSuggestions && (matchingBooks.length > 0 || matchingMembers.length > 0) && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-2xl z-50 overflow-hidden divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {/* Matching Borrowed Books Section */}
                  {matchingBooks.length > 0 && (
                    <div className="p-1">
                      <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-amber-50/80 rounded-md mb-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">book</span>
                        Active Borrowed Books (Click to Renew)
                      </div>
                      {matchingBooks.map((tx) => (
                        <div
                          key={`book-${tx._id}`}
                          onClick={() => handleSelectBookSuggestion(tx)}
                          className="px-3 py-2 hover:bg-amber-50/50 rounded-lg transition-colors cursor-pointer text-left flex items-center justify-between"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-bold text-slate-800 truncate">{tx.book?.title}</p>
                            <p className="text-[10px] text-slate-500 font-medium truncate">
                              ISBN: <span className="font-mono text-slate-700">{tx.book?.isbn || tx.book?.bookId || 'N/A'}</span>
                            </p>
                            <p className="text-[10px] text-amber-700 font-semibold truncate">
                              Borrower: {tx.user?.name} ({tx.user?.memberId || tx.user?.role})
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-[#881337] text-white flex-shrink-0">
                            Renew
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Matching Members Section */}
                  {matchingMembers.length > 0 && (
                    <div className="p-1">
                      <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-600 bg-slate-50 rounded-md mb-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[13px]">person</span>
                        Members
                      </div>
                      {matchingMembers.map((u) => (
                        <div
                          key={`user-${u._id}`}
                          onClick={() => handleSelectMember(u)}
                          className="px-3 py-2 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer text-left flex items-center justify-between"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-bold text-slate-800 truncate">{u.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {u.memberId || u.email} {u.grade ? `• ${u.grade}-${u.class}` : ''}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold capitalize border ${getRoleBadgeClass(
                              u.role
                            )} flex-shrink-0`}
                          >
                            {u.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* Right Column: Active Borrows Table List */}
          <div className="bg-white rounded-2xl shadow-2xs border border-slate-200/80 p-6 md:col-span-2 flex flex-col h-full space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
              <h3
                className="text-xs font-bold uppercase tracking-wider select-none flex items-center gap-1.5"
                style={{ color: '#881337' }}
              >
                <span className="material-symbols-outlined text-[18px]">menu_book</span>
                Active Borrowed Books
                {selectedMember && (
                  <span className="text-[11px] text-slate-500 font-normal ml-1">
                    ({activeBorrows.length} {activeBorrows.length === 1 ? 'book' : 'books'})
                  </span>
                )}
              </h3>

              {selectedMember && (
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    {selectedMember.name}
                    {selectedMember.memberId && <span className="text-slate-400 font-normal ml-1">({selectedMember.memberId})</span>}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold capitalize border ${getRoleBadgeClass(selectedMember.role)}`}>
                    {selectedMember.role}
                  </span>
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">error</span>
                <span>{error}</span>
              </div>
            )}

            {loadingBorrows ? (
              <div className="overflow-x-auto rounded-xl border border-slate-100 flex-1 animate-pulse">
                <table className="w-full min-w-[500px] text-left">
                  <thead className="bg-white border-b border-slate-200/80">
                    <tr>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-left" style={{ color: '#881337' }}>
                        Book Info
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Borrow Date
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Due Date
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[1, 2, 3].map((n) => (
                      <tr key={n}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-14 rounded-lg bg-slate-200 flex-shrink-0"></div>
                            <div className="space-y-1.5 flex-1">
                              <div className="h-3.5 bg-slate-200 rounded w-44"></div>
                              <div className="h-2.5 bg-slate-100 rounded w-28"></div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="h-4 bg-slate-200 rounded w-20 mx-auto"></div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="h-4 bg-slate-200 rounded w-20 mx-auto"></div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="h-8 bg-slate-200 rounded-xl w-24 mx-auto"></div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !selectedMember ? (
              <div className="flex-1 flex flex-col items-center justify-center py-20 bg-slate-50/30 rounded-xl border border-dashed border-slate-200 text-center px-4">
                <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3 border border-slate-200">
                  <span className="material-symbols-outlined text-3xl">barcode_scanner</span>
                </div>
                <h4 className="text-sm font-bold text-slate-700">Scan Barcode or Search</h4>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Scan the book's ISBN barcode or search a student/teacher name to display active borrowings here.
                </p>
              </div>
            ) : activeBorrows.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-20 bg-slate-50/30 rounded-xl border border-dashed border-slate-200">
                <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">check_circle</span>
                <p className="text-xs text-slate-500 font-semibold">No active borrows found for this user.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-100 flex-1">
                <table className="w-full min-w-[500px] text-left">
                  <thead className="sticky top-0 z-10 shadow-2xs bg-white border-b border-slate-200/80">
                    <tr>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-left" style={{ color: '#881337' }}>
                        Book Info
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Borrow Date
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Due Date
                      </th>
                      <th className="py-3.5 px-4 text-[13px] font-bold uppercase tracking-wide text-center" style={{ color: '#881337' }}>
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 text-xs font-medium">
                    {activeBorrows.map((b) => {
                      const isOverdue = new Date(b.dueDate) < new Date();
                      const isHighlighted = highlightedBookId && b.book?._id === highlightedBookId;

                      return (
                        <tr
                          key={b._id}
                          className={`transition-colors ${
                            isHighlighted ? 'bg-amber-50/80 border-l-4 border-l-[#9E0D0D]' : 'hover:bg-slate-50/50'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {b.book?.coverImageUrl ? (
                                <img
                                  src={b.book.coverImageUrl}
                                  alt="Book cover"
                                  className="w-9 h-12 object-contain rounded shadow-xs border border-slate-100"
                                />
                              ) : (
                                <div className="w-9 h-12 bg-slate-100 rounded flex items-center justify-center border border-dashed text-slate-400">
                                  <span className="material-symbols-outlined text-base">image</span>
                                </div>
                              )}
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <p className="font-bold text-xs text-slate-800 leading-tight">{b.book?.title}</p>
                                  {isHighlighted && (
                                    <span className="px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase bg-amber-500 text-white">
                                      Scanned Book
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 mt-0.5">by {b.book?.author || 'Unknown'}</p>
                                <p className="text-[9px] text-slate-400 font-mono mt-0.5">
                                  ISBN: {b.book?.isbn || b.book?.bookId || 'N/A'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-center font-semibold">{formatDate(b.issueDate)}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={isOverdue ? 'text-red-600 font-bold' : 'text-slate-700 font-semibold'}>
                              {formatDate(b.dueDate)}
                            </span>
                            {isOverdue && (
                              <span className="block text-[8px] bg-red-100 text-red-800 font-extrabold uppercase px-1 rounded-sm w-max mx-auto mt-0.5 border border-red-200">
                                Overdue
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => openRenewModal(b)}
                              className="px-3.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider text-white bg-[#881337] hover:bg-[#9E0D0D] transition-all cursor-pointer active:scale-95 shadow-2xs hover:shadow-md flex items-center gap-1 mx-auto"
                            >
                              <span className="material-symbols-outlined text-[13px]">autorenew</span>
                              Renew Book
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Date Picker Renewal Modal */}
      {showRenewModal && selectedBorrow && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowRenewModal(false)}></div>

          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full overflow-hidden relative z-10 p-6 animate-fadeIn">
            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-[#9E0D0D] mb-4 border border-red-100">
                <span className="material-symbols-outlined text-2xl font-bold">autorenew</span>
              </div>
              <h3 className="text-lg font-bold text-[#4C0000] mb-1">Renew Book Borrow</h3>
              <p className="text-xs text-slate-500 mb-4">
                Extending borrowing period for <strong className="text-slate-800">"{selectedBorrow.book?.title}"</strong>
              </p>

              {/* Form Input fields */}
              <div className="w-full text-left space-y-3.5 mb-6">
                <div>
                  <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Borrower</span>
                  <p className="text-xs font-bold text-slate-800 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                    {selectedMember.name} ({selectedMember.role})
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Current Due Date</span>
                    <p className="text-xs font-bold text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                      {formatDate(selectedBorrow.dueDate)}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Set New Due Date</span>
                    <input
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg outline-none border border-slate-200 focus:border-[#9E0D0D] focus:ring-4 focus:ring-[#9E0D0D]/10 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 w-full">
                <button
                  type="button"
                  onClick={() => setShowRenewModal(false)}
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-slate-50 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeRenewal}
                  disabled={saving || !newDueDate}
                  className="flex-1 px-4 py-2.5 bg-[#9E0D0D] hover:bg-[#7F0A0A] text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {saving ? (
                    <>
                      <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                      Processing...
                    </>
                  ) : (
                    'Confirm Renewal'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Custom Toast Notification (No native browser alert) */}
      {toast && (
        <div className="fixed top-3 left-0 lg:left-64 right-0 z-[9999] flex justify-center pointer-events-none">
          <div
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-white shadow-xl border animate-fadeIn ${
              toast.type === 'error'
                ? 'bg-rose-700 border-rose-600'
                : 'bg-emerald-600 border-emerald-500'
            }`}
          >
            <span className="material-symbols-outlined text-white font-bold" style={{ fontSize: 18 }}>
              {toast.type === 'error' ? 'error' : 'check_circle'}
            </span>
            <span className="text-xs font-bold">{toast.message}</span>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
