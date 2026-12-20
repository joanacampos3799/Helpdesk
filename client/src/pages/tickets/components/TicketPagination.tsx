import { useId } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { TICKET_PAGE_SIZES } from '@helpdesk/shared'
import { Button } from '@/ui/button'
import { Label } from '@/ui/label'
import { NativeSelect, NativeSelectOption } from '@/ui/native-select'

const SMALLEST_PAGE_SIZE = Math.min(...TICKET_PAGE_SIZES)

/**
 * "Rows per page" select, "Page X of Y" and previous / next buttons. Hidden
 * when every ticket fits on one page at the smallest size (10), since there
 * is nothing to page through or resize; still shown on a page past the end
 * (e.g. an old link), so there is a way back.
 */
export function TicketPagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}) {
  const id = useId()
  if (total <= SMALLEST_PAGE_SIZE && page <= 1) return null
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  // A size from an edited link (e.g. ?pageSize=30) stays selectable.
  const sizes: readonly number[] = TICKET_PAGE_SIZES.includes(
    pageSize as (typeof TICKET_PAGE_SIZES)[number],
  )
    ? TICKET_PAGE_SIZES
    : [...TICKET_PAGE_SIZES, pageSize].sort((a, b) => a - b)

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 text-sm"
    >
      <div className="flex items-center gap-2">
        <Label htmlFor={`${id}-page-size`} className="font-normal">
          Rows per page
        </Label>
        <NativeSelect
          id={`${id}-page-size`}
          size="sm"
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
        >
          {sizes.map((size) => (
            <NativeSelectOption key={size} value={size}>
              {size}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">
          Page {page} of {pageCount}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.min(page - 1, pageCount))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </nav>
  )
}
