import React, { useMemo, useState } from 'react'
import {
  GUIDE_SECTIONS, CHANGELOG, GUIDE_VERSION, GUIDE_UPDATED,
  type GuideSection, type Block,
} from '@/lib/guideContent'
import { BookOpen, Search, Lightbulb, AlertTriangle, History, ChevronRight } from 'lucide-react'

const BlockView: React.FC<{ block: Block }> = ({ block }) => {
  switch (block.type) {
    case 'p':
      return <p className="text-[13.5px] text-[#C2C9D4] leading-relaxed">{block.text}</p>
    case 'steps':
      return (
        <ol className="space-y-2">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-3 text-[13.5px] text-[#C2C9D4] leading-relaxed">
              <span className="shrink-0 w-5 h-5 rounded-full bg-[#2E6FF2]/15 text-[#2E6FF2] text-[11px] font-bold flex items-center justify-center mt-0.5">{i + 1}</span>
              <span>{it}</span>
            </li>
          ))}
        </ol>
      )
    case 'list':
      return (
        <ul className="space-y-1.5">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-2.5 text-[13.5px] text-[#C2C9D4] leading-relaxed">
              <ChevronRight className="w-4 h-4 text-[#6B7585] shrink-0 mt-0.5" />
              <span>{it}</span>
            </li>
          ))}
        </ul>
      )
    case 'tip':
      return (
        <div className="flex gap-2.5 bg-emerald-500/5 border border-emerald-500/20 rounded-lg p-3">
          <Lightbulb className="w-4.5 h-4.5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-emerald-200/90 leading-relaxed"><b className="font-semibold">Mẹo:</b> {block.text}</p>
        </div>
      )
    case 'warn':
      return (
        <div className="flex gap-2.5 bg-amber-500/5 border border-amber-500/20 rounded-lg p-3">
          <AlertTriangle className="w-4.5 h-4.5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-amber-200/90 leading-relaxed"><b className="font-semibold">Lưu ý:</b> {block.text}</p>
        </div>
      )
  }
}

const sectionText = (s: GuideSection): string => {
  const parts = [s.title, s.summary]
  for (const b of s.blocks) {
    if (b.type === 'p' || b.type === 'tip' || b.type === 'warn') parts.push(b.text)
    else parts.push(...b.items)
  }
  return parts.join(' ').toLowerCase()
}

export const Guide: React.FC = () => {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return GUIDE_SECTIONS
    return GUIDE_SECTIONS.filter(s => sectionText(s).includes(q))
  }, [query])

  const scrollTo = (id: string) => {
    document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#2E6FF2]">
            <BookOpen className="w-5 h-5" />
            <span className="text-[11px] font-bold tracking-wider uppercase">Trung tâm trợ giúp</span>
          </div>
          <h1 className="text-[24px] font-bold text-[#F7F9FB] tracking-tight">Hướng dẫn sử dụng (HDSD)</h1>
          <p className="text-[13px] text-[#97A1B0]">Hướng dẫn chi tiết cách dùng từng tính năng. Cập nhật theo mỗi lần nâng cấp.</p>
        </div>
        <div className="text-[11px] text-[#6B7585] md:text-right">
          <div>Phiên bản tài liệu <span className="font-mono text-[#97A1B0]">v{GUIDE_VERSION}</span></div>
          <div>Cập nhật: <span className="font-mono text-[#97A1B0]">{GUIDE_UPDATED}</span></div>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-[520px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7585] w-4.5 h-4.5" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm trong hướng dẫn… (vd: cảnh báo, VaR, tối ưu)"
          className="w-full h-10 bg-[#151A21] border border-[#232B36] rounded-lg pl-10 pr-3 text-[13px] text-[#E4E8EE] outline-none focus:border-[#2E6FF2]"
        />
      </div>

      <div className="flex gap-6">
        {/* TOC */}
        <aside className="hidden lg:block w-[240px] shrink-0">
          <div className="sticky top-20 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7585] px-3 pb-2">Mục lục</p>
            {GUIDE_SECTIONS.map((s) => {
              const Icon = s.icon
              return (
                <button
                  key={s.id}
                  onClick={() => scrollTo(s.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] transition-colors text-left"
                >
                  <Icon className="w-4 h-4 shrink-0 text-[#6B7585]" />
                  <span className="truncate">{s.title}</span>
                </button>
              )
            })}
            <button
              onClick={() => scrollTo('changelog')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] text-[#97A1B0] hover:text-[#E4E8EE] hover:bg-[#1C232C] transition-colors text-left"
            >
              <History className="w-4 h-4 shrink-0 text-[#6B7585]" />
              <span>Nhật ký cập nhật</span>
            </button>
          </div>
        </aside>

        {/* Content */}
        <div className="flex-grow min-w-0 space-y-5">
          {filtered.length === 0 && (
            <div className="text-[13px] text-[#97A1B0] bg-[#151A21] border border-[#232B36] rounded-xl p-6 text-center">
              Không tìm thấy nội dung khớp “{query}”. Thử từ khóa khác.
            </div>
          )}

          {filtered.map((s) => {
            const Icon = s.icon
            return (
              <section
                key={s.id}
                id={`sec-${s.id}`}
                className="scroll-mt-20 bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4"
              >
                <div className="flex items-start gap-3 border-b border-[#232B36] pb-3">
                  <div className="p-2 bg-[#0C0F14] border border-[#232B36] rounded-lg shrink-0">
                    <Icon className="w-5 h-5 text-[#2E6FF2]" />
                  </div>
                  <div>
                    <h2 className="text-[16px] font-bold text-[#F7F9FB]">{s.title}</h2>
                    <p className="text-[12.5px] text-[#97A1B0]">{s.summary}</p>
                  </div>
                </div>
                <div className="space-y-3.5">
                  {s.blocks.map((b, i) => <BlockView key={i} block={b} />)}
                </div>
              </section>
            )
          })}

          {/* Changelog */}
          {!query && (
            <section id="sec-changelog" className="scroll-mt-20 bg-[#151A21] border border-[#232B36] rounded-xl p-5 md:p-6 space-y-4">
              <div className="flex items-start gap-3 border-b border-[#232B36] pb-3">
                <div className="p-2 bg-[#0C0F14] border border-[#232B36] rounded-lg shrink-0">
                  <History className="w-5 h-5 text-[#2E6FF2]" />
                </div>
                <div>
                  <h2 className="text-[16px] font-bold text-[#F7F9FB]">Nhật ký cập nhật</h2>
                  <p className="text-[12.5px] text-[#97A1B0]">Thay đổi của tài liệu theo từng phiên bản.</p>
                </div>
              </div>
              <div className="space-y-4">
                {CHANGELOG.map((c) => (
                  <div key={c.version} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded bg-[#2E6FF2]/10 text-[#2E6FF2] border border-[#2E6FF2]/20">v{c.version}</span>
                      <span className="text-[11px] text-[#6B7585] font-mono">{c.date}</span>
                    </div>
                    <ul className="space-y-1.5 pl-1">
                      {c.changes.map((ch, i) => (
                        <li key={i} className="flex gap-2.5 text-[13px] text-[#C2C9D4] leading-relaxed">
                          <ChevronRight className="w-4 h-4 text-[#6B7585] shrink-0 mt-0.5" />
                          <span>{ch}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Disclaimer footer */}
          <p className="text-[11px] text-[#6B7585] leading-relaxed px-1">
            VIET-TRADER là công cụ phân tích & hỗ trợ quyết định, KHÔNG phải lời khuyên đầu tư và CHỈ mô phỏng (không đặt lệnh thật). Nhà đầu tư tự chịu trách nhiệm với quyết định của mình.
          </p>
        </div>
      </div>
    </div>
  )
}
