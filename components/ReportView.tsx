
import React, { useMemo, useState, useEffect } from 'react';
import { Transaction, TransactionType, GroupedCategory } from '../types';
import { getCategories } from '../services/storageService';
import { PAYMENT_MODES } from '../constants';
import { ArrowLeft, TrendingUp, TrendingDown, BookOpen, Layers, ChevronRight, Calendar, FileSpreadsheet, FileText, Filter, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';

interface Props {
  transactions: Transaction[];
  onBack: () => void;
}

interface CategoryStat {
  income: number;
  expense: number;
  net: number;
  count: number;
}

type Tab = 'SUMMARY' | 'CATEGORIES';

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#6366f1', '#14b8a6'];

export const ReportView: React.FC<Props> = ({ transactions, onBack }) => {
  const [activeTab, setActiveTab] = useState<Tab>('SUMMARY');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<GroupedCategory[]>([]);
  
  // Filters
  const [showFilters, setShowFilters] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterMode, setFilterMode] = useState('');

  useEffect(() => {
    setCategories(getCategories());
  }, []);

  // --- Data Filtering ---

  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      // Date Filter
      if (startDate && new Date(t.date) < new Date(startDate)) return false;
      if (endDate && new Date(t.date) > new Date(endDate)) return false;
      
      // Category Filter
      if (filterCategory && t.category !== filterCategory) return false;

      // Mode Filter
      if (filterMode && t.paymentMode !== filterMode) return false;

      return true;
    });
  }, [transactions, startDate, endDate, filterCategory, filterMode]);

  // --- Data Aggregation ---

  const categoryStats = useMemo(() => {
    const stats: Record<string, CategoryStat> = {};
    
    filteredTransactions.forEach(t => {
      if (!stats[t.category]) {
        stats[t.category] = { income: 0, expense: 0, net: 0, count: 0 };
      }
      if (t.type === TransactionType.INCOME) {
        stats[t.category].income += t.amount;
        stats[t.category].net += t.amount;
      } else {
        stats[t.category].expense += t.amount;
        stats[t.category].net -= t.amount;
      }
      stats[t.category].count += 1;
    });

    return stats;
  }, [filteredTransactions]);

  const groupStats = useMemo(() => {
    const stats: Record<string, { income: number; expense: number; net: number }> = {};
    
    const getGroup = (catName: string) => {
      for (const group of categories) {
        if (group.items.includes(catName)) return group.group;
      }
      return "Personal";
    };

    filteredTransactions.forEach(t => {
      const group = getGroup(t.category);
      if (!stats[group]) {
        stats[group] = { income: 0, expense: 0, net: 0 };
      }
      if (t.type === TransactionType.INCOME) {
        stats[group].income += t.amount;
        stats[group].net += t.amount;
      } else {
        stats[group].expense += t.amount;
        stats[group].net -= t.amount;
      }
    });

    return Object.entries(stats)
      .map(([name, vals]) => ({ name, ...vals }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  }, [filteredTransactions, categories]);

  const ledgerTransactions = useMemo(() => {
    if (!selectedCategory) return [];
    return filteredTransactions
      .filter(t => t.category === selectedCategory)
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [filteredTransactions, selectedCategory]);

  // --- Chart Data Helpers ---

  const pieData = useMemo(() => {
    return (Object.entries(categoryStats) as [string, CategoryStat][])
      .filter(([_, stat]) => stat.expense > 0)
      .map(([name, stat]) => ({ name, value: stat.expense }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8); // Top 8 expenses only for readability
  }, [categoryStats]);

  const barData = useMemo(() => {
    return groupStats.map(g => ({
      name: g.name.split(' ')[0], // Shorten name for X-axis
      Income: g.income,
      Expense: g.expense
    }));
  }, [groupStats]);

  // --- Export Functions ---

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryData = groupStats.map(g => ({
      "Group": g.name,
      "Total Income": g.income,
      "Total Expense": g.expense,
      "Net Balance": g.net
    }));
    const wsSummary = XLSX.utils.json_to_sheet(summaryData);
    XLSX.utils.book_append_sheet(wb, wsSummary, "Balance Sheet");

    const catData = (Object.entries(categoryStats) as [string, CategoryStat][]).map(([name, stat]) => ({
      "Category": name,
      "Income": stat.income,
      "Expense": stat.expense,
      "Net": stat.net,
      "Tx Count": stat.count
    }));
    const wsCats = XLSX.utils.json_to_sheet(catData);
    XLSX.utils.book_append_sheet(wb, wsCats, "Categories");

    const ledgerData = filteredTransactions.map(t => ({
      "Date": new Date(t.date).toLocaleDateString(),
      "Type": t.type,
      "Category": t.category,
      "Amount": t.amount,
      "Payment Mode": t.paymentMode || '',
      "Note": t.note || ''
    }));
    const wsLedger = XLSX.utils.json_to_sheet(ledgerData);
    XLSX.utils.book_append_sheet(wb, wsLedger, "Transactions");

    XLSX.writeFile(wb, `WealthTrack_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    const dateStr = new Date().toLocaleDateString();

    doc.setFontSize(18);
    doc.setTextColor(40, 40, 40);
    doc.text("WealthTrack AI - Financial Report", 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    
    const filterText = startDate || endDate ? `Period: ${startDate || 'Start'} to ${endDate || 'Now'}` : "Period: All Time";
    doc.text(`Generated: ${dateStr} | ${filterText}`, 14, 26);

    let finalY = 30;

    doc.setFontSize(14);
    doc.setTextColor(0, 0, 0);
    doc.text("Balance Sheet (By Group)", 14, finalY + 10);
    
    autoTable(doc, {
      startY: finalY + 15,
      head: [['Group', 'Income', 'Expense', 'Net Balance']],
      body: groupStats.map(g => [
        g.name, 
        g.income.toLocaleString('en-IN'), 
        g.expense.toLocaleString('en-IN'), 
        g.net.toLocaleString('en-IN')
      ]),
      headStyles: { fillColor: [66, 133, 244] },
    });
    
    // @ts-ignore
    finalY = doc.lastAutoTable.finalY + 15;

    doc.text("Category Performance", 14, finalY);
    
    const catRows = (Object.entries(categoryStats) as [string, CategoryStat][])
      .sort(([, a], [, b]) => Math.abs(b.net) - Math.abs(a.net))
      .map(([name, stat]) => [
        name,
        stat.income.toLocaleString('en-IN'),
        stat.expense.toLocaleString('en-IN'),
        stat.net.toLocaleString('en-IN')
      ]);

    autoTable(doc, {
      startY: finalY + 5,
      head: [['Category', 'Income', 'Expense', 'Net']],
      body: catRows,
      headStyles: { fillColor: [76, 175, 80] },
    });

    doc.save(`WealthTrack_Report_${dateStr}.pdf`);
  };

  // --- Render Helpers ---

  const formatCurrency = (amount: number) => {
    return amount.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    });
  };

  // --- Ledger View ---
  if (selectedCategory) {
    const stats = categoryStats[selectedCategory];
    return (
      <div className="flex flex-col h-full bg-slate-50">
        <div className="p-4 bg-white shadow-sm flex items-center gap-4 sticky top-0 z-10">
          <button onClick={() => setSelectedCategory(null)} className="p-2 bg-slate-100 rounded-full hover:bg-slate-200">
            <ArrowLeft className="w-5 h-5 text-slate-600" />
          </button>
          <div>
             <h2 className="text-lg font-bold text-slate-800 leading-tight">{selectedCategory}</h2>
             <span className="text-xs text-slate-500">Ledger</span>
          </div>
        </div>

        <div className="p-4 flex-1 overflow-y-auto no-scrollbar">
          <div className="bg-white p-4 rounded-2xl shadow-sm mb-6 grid grid-cols-3 gap-2 text-center divide-x divide-slate-100">
             <div>
                <p className="text-[10px] uppercase font-bold text-emerald-600 mb-1">Total In</p>
                <p className="font-bold text-slate-700 text-sm">{formatCurrency(stats?.income || 0)}</p>
             </div>
             <div>
                <p className="text-[10px] uppercase font-bold text-rose-600 mb-1">Total Out</p>
                <p className="font-bold text-slate-700 text-sm">{formatCurrency(stats?.expense || 0)}</p>
             </div>
             <div>
                <p className="text-[10px] uppercase font-bold text-blue-600 mb-1">Balance</p>
                <p className={`font-bold text-sm ${(stats?.net || 0) >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                    {formatCurrency(stats?.net || 0)}
                </p>
             </div>
          </div>

          <h3 className="font-bold text-slate-700 mb-3 px-1 flex items-center gap-2">
            <Calendar className="w-4 h-4" /> Transactions
          </h3>
          
          <div className="space-y-3 pb-20">
            {ledgerTransactions.map(t => (
              <div key={t.id} className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-col gap-2">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-xs font-bold text-slate-400 block mb-0.5">
                      {new Date(t.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                    <span className="text-slate-800 font-medium">
                        {t.note || "No description"}
                    </span>
                  </div>
                  <span className={`font-bold text-lg ${t.type === TransactionType.INCOME ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {t.type === TransactionType.INCOME ? '+' : '-'}
                    {Math.abs(t.amount).toLocaleString('en-IN')}
                  </span>
                </div>
                {t.paymentMode && (
                  <div className="self-start px-2 py-1 rounded bg-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                    {t.paymentMode}
                  </div>
                )}
              </div>
            ))}
            {ledgerTransactions.length === 0 && (
              <p className="text-center text-slate-400 py-4">No transactions found.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Main Report View ---
  return (
    <div className="flex flex-col h-full bg-slate-50">
      <div className="bg-white shadow-sm sticky top-0 z-10">
        <div className="p-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 bg-slate-100 rounded-full hover:bg-slate-200">
              <ArrowLeft className="w-5 h-5 text-slate-600" />
            </button>
            <h2 className="text-xl font-bold text-slate-800">Reports</h2>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`p-2 rounded-lg transition-colors ${showFilters ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-600'}`}
              title="Filter Data"
            >
              <Filter className="w-5 h-5" />
            </button>
            <button 
              onClick={handleExportExcel}
              className="p-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
              title="Download Excel"
            >
              <FileSpreadsheet className="w-5 h-5" />
            </button>
            <button 
              onClick={handleExportPDF}
              className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors"
              title="Download PDF"
            >
              <FileText className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters Section */}
        {showFilters && (
          <div className="px-4 pb-4 animate-in slide-in-from-top-2">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-2 gap-3">
              <div className="col-span-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">From</label>
                <input 
                  type="date" 
                  value={startDate} 
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full p-2 text-xs border rounded bg-white"
                />
              </div>
              <div className="col-span-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">To</label>
                <input 
                  type="date" 
                  value={endDate} 
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full p-2 text-xs border rounded bg-white"
                />
              </div>
              <div className="col-span-1">
                 <label className="text-[10px] font-bold text-slate-400 uppercase">Payment Mode</label>
                 <select 
                    value={filterMode} 
                    onChange={e => setFilterMode(e.target.value)}
                    className="w-full p-2 text-xs border rounded bg-white"
                 >
                   <option value="">All Modes</option>
                   {PAYMENT_MODES.map(mode => (
                     <option key={mode} value={mode}>{mode}</option>
                   ))}
                 </select>
              </div>
              <div className="col-span-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Category</label>
                <select 
                   value={filterCategory} 
                   onChange={e => setFilterCategory(e.target.value)}
                   className="w-full p-2 text-xs border rounded bg-white"
                >
                  <option value="">All Categories</option>
                  {categories.flatMap(g => g.items).map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              {(startDate || endDate || filterCategory || filterMode) && (
                <button 
                  onClick={() => {
                    setStartDate(''); setEndDate(''); setFilterCategory(''); setFilterMode('');
                  }}
                  className="col-span-2 text-xs text-red-500 font-bold flex items-center justify-center gap-1 mt-1"
                >
                  <X className="w-3 h-3" /> Clear Filters
                </button>
              )}
            </div>
          </div>
        )}
        
        {/* Tabs */}
        <div className="flex px-4 border-b border-slate-100">
          <button 
            onClick={() => setActiveTab('SUMMARY')}
            className={`flex-1 pb-3 text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors ${activeTab === 'SUMMARY' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400'}`}
          >
            <Layers className="w-4 h-4" /> Balance Sheet
          </button>
          <button 
            onClick={() => setActiveTab('CATEGORIES')}
            className={`flex-1 pb-3 text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition-colors ${activeTab === 'CATEGORIES' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400'}`}
          >
            <BookOpen className="w-4 h-4" /> Categories
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar p-4 pb-20">
        
        {activeTab === 'SUMMARY' && (
          <div className="space-y-4">
             {/* Charts */}
             {barData.length > 0 && (
               <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm h-64">
                 <h3 className="text-xs font-bold text-slate-400 uppercase mb-2">Income vs Expense (By Group)</h3>
                 <ResponsiveContainer width="100%" height="100%">
                   <BarChart data={barData}>
                     <CartesianGrid strokeDasharray="3 3" vertical={false} />
                     <XAxis dataKey="name" fontSize={10} tickLine={false} />
                     <YAxis fontSize={10} tickLine={false} tickFormatter={(val) => `${val/1000}k`} />
                     <RechartsTooltip 
                       formatter={(value: number) => formatCurrency(value)}
                       contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                     />
                     <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                     <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                     <Bar dataKey="Expense" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                   </BarChart>
                 </ResponsiveContainer>
               </div>
             )}

            {groupStats.map(group => (
              <div key={group.name} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-slate-800 text-lg">{group.name}</h3>
                    <div className={`px-3 py-1 rounded-full text-xs font-bold ${group.net >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        Net: {formatCurrency(group.net)}
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-3 rounded-xl">
                        <div className="flex items-center gap-2 mb-1 text-emerald-600">
                            <TrendingUp className="w-4 h-4" />
                            <span className="text-[10px] font-bold uppercase">Inflow</span>
                        </div>
                        <p className="font-semibold text-slate-700">{formatCurrency(group.income)}</p>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-xl">
                        <div className="flex items-center gap-2 mb-1 text-rose-600">
                            <TrendingDown className="w-4 h-4" />
                            <span className="text-[10px] font-bold uppercase">Outflow</span>
                        </div>
                        <p className="font-semibold text-slate-700">{formatCurrency(group.expense)}</p>
                    </div>
                </div>
              </div>
            ))}
             {groupStats.length === 0 && <p className="text-center text-slate-400 py-10">No data matches your filters.</p>}
          </div>
        )}

        {activeTab === 'CATEGORIES' && (
          <div className="space-y-3">
             {/* Charts */}
             {pieData.length > 0 && (
               <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm h-64 mb-4">
                 <h3 className="text-xs font-bold text-slate-400 uppercase mb-2">Top Expenses Breakdown</h3>
                 <ResponsiveContainer width="100%" height="100%">
                   <PieChart>
                     <Pie
                       data={pieData}
                       cx="50%"
                       cy="50%"
                       innerRadius={60}
                       outerRadius={80}
                       paddingAngle={5}
                       dataKey="value"
                     >
                       {pieData.map((entry, index) => (
                         <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                       ))}
                     </Pie>
                     <RechartsTooltip formatter={(value: number) => formatCurrency(value)} />
                     <Legend 
                        layout="vertical" 
                        verticalAlign="middle" 
                        align="right" 
                        wrapperStyle={{ fontSize: '10px' }} 
                     />
                   </PieChart>
                 </ResponsiveContainer>
               </div>
             )}

             <div className="bg-slate-100 p-3 rounded-lg text-slate-500 text-xs text-center mb-2">
                Tap on any category to view its transaction ledger.
             </div>

             {(Object.entries(categoryStats) as [string, CategoryStat][])
                .sort(([, a], [, b]) => Math.abs(b.net) - Math.abs(a.net))
                .map(([name, stats]) => (
                <button 
                  key={name}
                  onClick={() => setSelectedCategory(name)}
                  className="w-full bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex flex-col gap-3 active:scale-[0.99] transition-transform"
                >
                  <div className="w-full flex justify-between items-center border-b border-slate-50 pb-2">
                    <span className="font-bold text-slate-800 text-left text-lg">{name}</span>
                    <ChevronRight className="w-5 h-5 text-slate-300" />
                  </div>
                  
                  <div className="w-full flex justify-between items-center text-sm">
                    <div className="flex gap-4">
                        <div className="flex flex-col items-start">
                            <span className="text-[10px] text-slate-400 font-bold uppercase">Given</span>
                            <span className="text-rose-600 font-semibold">{stats.expense > 0 ? '-' : ''}{Math.abs(stats.expense).toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex flex-col items-start">
                             <span className="text-[10px] text-slate-400 font-bold uppercase">Taken</span>
                             <span className="text-emerald-600 font-semibold">{stats.income > 0 ? '+' : ''}{Math.abs(stats.income).toLocaleString('en-IN')}</span>
                        </div>
                    </div>
                    <div className="flex flex-col items-end">
                        <span className="text-[10px] text-slate-400 font-bold uppercase">Net</span>
                        <span className={`font-bold text-base ${stats.net >= 0 ? 'text-blue-600' : 'text-slate-700'}`}>
                            {formatCurrency(stats.net)}
                        </span>
                    </div>
                  </div>
                </button>
             ))}
             {Object.keys(categoryStats).length === 0 && (
                <p className="text-center text-slate-400 py-10">No transactions match filters.</p>
             )}
          </div>
        )}
      </div>
    </div>
  );
};
