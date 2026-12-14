import type { CSSProperties } from 'react'
import { Search, X } from 'lucide-react'

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel: string
  style?: CSSProperties
}

export default function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  style,
}: SearchInputProps) {
  return (
    <div className="table-search" style={style}>
      <Search size={16} />
      <input
        placeholder={placeholder}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ paddingRight: value ? 32 : 14 }}
      />
      {value && (
        <button
          type="button"
          className="table-search-clear"
          onClick={() => onChange('')}
          aria-label="Clear search"
          title="Clear search"
        >
          <X size={13} />
        </button>
      )}
    </div>
  )
}
