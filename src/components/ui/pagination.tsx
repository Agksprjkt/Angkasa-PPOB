import * as React from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

function Pagination({ className, ...props }: React.ComponentProps<'nav'>) {
  return (
    <nav
      role="navigation"
      aria-label="pagination"
      data-slot="pagination"
      className={cn('mx-auto flex w-full justify-center', className)}
      {...props}
    />
  );
}

function PaginationContent({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn('flex items-center gap-1', className)}
      {...props}
    />
  );
}

function PaginationItem(props: React.ComponentProps<'li'>) {
  return <li data-slot="pagination-item" {...props} />;
}

type PaginationLinkProps = Omit<ButtonProps, 'variant'> & {
  isActive?: boolean;
};

function PaginationLink({
  className,
  isActive = false,
  size = 'icon',
  type = 'button',
  ...props
}: PaginationLinkProps) {
  return (
    <Button
      type={type}
      variant={isActive ? 'outline' : 'ghost'}
      size={size}
      aria-current={isActive ? 'page' : undefined}
      data-slot="pagination-link"
      data-active={isActive}
      className={cn(
        'h-8 min-w-8 rounded-md text-xs',
        size === 'icon' ? 'w-8 px-0' : 'gap-1 px-2.5',
        isActive && 'border-slate-300 bg-slate-50 text-slate-950',
        className,
      )}
      {...props}
    />
  );
}

type PaginationNavigationProps = Omit<PaginationLinkProps, 'children' | 'size' | 'isActive'> & {
  text?: string;
};

function PaginationPrevious({
  className,
  text = 'Sebelumnya',
  ...props
}: PaginationNavigationProps) {
  return (
    <PaginationLink
      aria-label="Halaman sebelumnya"
      size="default"
      className={cn('whitespace-nowrap', className)}
      {...props}
    >
      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
      <span>{text}</span>
    </PaginationLink>
  );
}

function PaginationNext({
  className,
  text = 'Berikutnya',
  ...props
}: PaginationNavigationProps) {
  return (
    <PaginationLink
      aria-label="Halaman berikutnya"
      size="default"
      className={cn('whitespace-nowrap', className)}
      {...props}
    >
      <span>{text}</span>
      <ChevronRight aria-hidden="true" className="h-4 w-4" />
    </PaginationLink>
  );
}

function PaginationEllipsis({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      aria-hidden="true"
      data-slot="pagination-ellipsis"
      className={cn('flex h-8 w-8 items-center justify-center text-slate-500', className)}
      {...props}
    >
      <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">Halaman lainnya</span>
    </span>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
