import React, { useState, useMemo } from 'react'

export interface Column<T> {
  key: string
  header: React.ReactNode
  render?: (row: T) => React.ReactNode
  align?: 'left' | 'center' | 'right'
  sortable?: boolean
  sortValue?: (row: T) => string | number
}

interface DataTableProps<T> {
  columns: Column<T>[]
  data: T[]
  pageSize?: number
  searchPlaceholder?: string
  searchKey?: keyof T | ((row: T) => string)
  onRowClick?: (row: T) => void
  dense?: boolean
  emptyMessage?: string
}

export function DataTable<T extends { id?: string | number }>({
  columns,
  data,
  pageSize = 10,
  searchPlaceholder,
  searchKey,
  onRowClick,
  dense = false,
  emptyMessage = 'Không tìm thấy kết quả phù hợp.',
}: DataTableProps<T>) {
  const [searchTerm, setSearchTerm] = useState('')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [currentPage, setCurrentPage] = useState(1)

  // 1. Client-side Search Filter
  const filteredData = useMemo(() => {
    if (!searchTerm || !searchKey) return data

    return data.filter((row) => {
      let searchVal = ''
      if (typeof searchKey === 'function') {
        searchVal = searchKey(row)
      } else if (searchKey) {
        searchVal = String(row[searchKey] || '')
      }
      return searchVal.toLowerCase().includes(searchTerm.toLowerCase())
    })
  }, [data, searchTerm, searchKey])

  // 2. Client-side Sort
  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData

    const col = columns.find((c) => c.key === sortKey)
    if (!col) return filteredData

    const sorted = [...filteredData].sort((a, b) => {
      let valA: any = col.sortValue ? col.sortValue(a) : (a as any)[sortKey]
      let valB: any = col.sortValue ? col.sortValue(b) : (b as any)[sortKey]

      if (valA === undefined || valA === null) valA = ''
      if (valB === undefined || valB === null) valB = ''

      if (typeof valA === 'string' && typeof valB === 'string') {
        return valA.localeCompare(valB, 'vi')
      }
      return valA - valB
    })

    return sortDirection === 'asc' ? sorted : sorted.reverse()
  }, [filteredData, sortKey, sortDirection, columns])

  // Reset page on search or filter change
  useMemo(() => {
    setCurrentPage(1)
  }, [searchTerm, sortKey])

  // 3. Pagination calculation
  const totalPages = Math.ceil(sortedData.length / pageSize)
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return sortedData.slice(start, start + pageSize)
  }, [sortedData, currentPage, pageSize])

  const handleSort = (col: Column<T>) => {
    if (!col.sortable) return

    if (sortKey === col.key) {
      if (sortDirection === 'asc') {
        setSortDirection('desc')
      } else {
        setSortKey(null) // hủy sort
      }
    } else {
      setSortKey(col.key)
      setSortDirection('asc')
    }
  }

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      {searchPlaceholder && searchKey && (
        <div className="relative w-full md:max-w-xs">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[#8c90a0] text-[18px]">
            search
          </span>
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-9 bg-[#0C0F14] border border-[#232B36] rounded-lg pl-9 pr-4 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2] transition-colors"
          />
        </div>
      )}

      {/* Table Container - Responsive wrapper */}
      <div className="bg-[#151A21] border border-[#232B36] rounded-xl overflow-hidden shadow-xs">
        {/* Desktop View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-[#0C0F14] border-b border-[#232B36] text-[11px] font-semibold uppercase tracking-wider text-[#6B7585] sticky top-0 z-10">
              <tr>
                {columns.map((col) => {
                  const isSorted = sortKey === col.key
                  const alignClass =
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col)}
                      className={`px-4 py-3 select-none ${alignClass} ${
                        col.sortable ? 'cursor-pointer hover:text-[#E4E8EE] transition-colors' : ''
                      }`}
                    >
                      <div className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'flex-row-reverse' : ''}`}>
                        <span>{col.header}</span>
                        {col.sortable && (
                          <span className="material-symbols-outlined text-[14px]">
                            {isSorted
                              ? sortDirection === 'asc'
                                ? 'arrow_drop_up'
                                : 'arrow_drop_down'
                              : 'swap_vert'}
                          </span>
                        )}
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232B36]">
              {paginatedData.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center text-[#97A1B0] text-[13px]">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                paginatedData.map((row, index) => (
                  <tr
                    key={row.id || index}
                    onClick={() => onRowClick && onRowClick(row)}
                    className={`group hover:bg-[#1C232C] transition-colors ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${dense ? 'h-10' : 'h-12'}`}
                  >
                    {columns.map((col) => {
                      const alignClass =
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-2 text-[13px] text-[#E4E8EE] ${alignClass} ${
                            col.align === 'right' ? 'font-mono' : ''
                          }`}
                        >
                          {col.render ? col.render(row) : String((row as any)[col.key] || '')}
                        </td>
                      )
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile View - Card List */}
        <div className="md:hidden divide-y divide-[#232B36]">
          {paginatedData.length === 0 ? (
            <div className="px-4 py-8 text-center text-[#97A1B0] text-[13px]">
              {emptyMessage}
            </div>
          ) : (
            paginatedData.map((row, index) => (
              <div
                key={row.id || index}
                onClick={() => onRowClick && onRowClick(row)}
                className={`p-4 hover:bg-[#1C232C] transition-colors ${
                  onRowClick ? 'cursor-pointer' : ''
                } flex flex-col gap-2`}
              >
                {columns.map((col) => {
                  // Giả định cột đầu tiên là Title/Key (ví dụ Mã CP hoặc ID)
                  const isHeader = col.key === columns[0].key
                  
                  if (isHeader) {
                    return (
                      <div key={col.key} className="flex justify-between items-center">
                        <span className="font-bold text-[14px] text-[#F7F9FB]">
                          {col.render ? col.render(row) : String((row as any)[col.key] || '')}
                        </span>
                        {/* Nếu có thể, hiển thị thêm cột thứ 2 làm meta ở header */}
                        {columns[1] && (
                          <span className="text-[12px]">
                            {columns[1].render ? columns[1].render(row) : String((row as any)[columns[1].key] || '')}
                          </span>
                        )}
                      </div>
                    )
                  }
                  
                  // Bỏ qua cột thứ 2 đã đưa lên header
                  if (col.key === columns[1]?.key) return null

                  return (
                    <div key={col.key} className="flex justify-between items-center text-[13px]">
                      <span className="text-[#97A1B0] text-[11px] uppercase tracking-wider">{col.header}</span>
                      <span className={`${col.align === 'right' ? 'font-mono' : ''}`}>
                        {col.render ? col.render(row) : String((row as any)[col.key] || '')}
                      </span>
                    </div>
                  )
                })}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between py-2 text-[13px] text-[#97A1B0] select-none">
          <div>
            Hiển thị <span className="font-medium text-[#E4E8EE]">{(currentPage - 1) * pageSize + 1}</span> -{' '}
            <span className="font-medium text-[#E4E8EE]">
              {Math.min(currentPage * pageSize, sortedData.length)}
            </span>{' '}
            trên <span className="font-medium text-[#E4E8EE]">{sortedData.length}</span> kết quả
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="px-3 h-8 border border-[#232B36] hover:bg-[#1C232C] disabled:opacity-50 disabled:hover:bg-transparent rounded-lg font-medium transition-colors"
            >
              Trước
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="px-3 h-8 border border-[#232B36] hover:bg-[#1C232C] disabled:opacity-50 disabled:hover:bg-transparent rounded-lg font-medium transition-colors"
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
