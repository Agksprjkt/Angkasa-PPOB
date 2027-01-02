'use client';

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const drawerPointerState = new WeakMap<HTMLElement, {
  pointerId: number;
  startY: number;
  startTop: number;
  offset: number;
  expanded: boolean;
}>();

let activeDialogCount = 0;
let lockedBodyState: {
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  overflow: string;
  paddingRight: string;
  scrollY: number;
} | null = null;

function lockPageScroll() {
  if (activeDialogCount === 0) {
    const body = document.body;
    lockedBodyState = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
      scrollY: window.scrollY,
    };

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const currentPadding = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
    body.style.position = "fixed";
    body.style.top = `-${lockedBodyState.scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${currentPadding + scrollbarWidth}px`;
    }
  }
  activeDialogCount += 1;
}

function unlockPageScroll() {
  activeDialogCount = Math.max(0, activeDialogCount - 1);
  if (activeDialogCount !== 0 || !lockedBodyState) return;

  const body = document.body;
  const { scrollY, ...styles } = lockedBodyState;
  body.style.position = styles.position;
  body.style.top = styles.top;
  body.style.left = styles.left;
  body.style.right = styles.right;
  body.style.width = styles.width;
  body.style.overflow = styles.overflow;
  body.style.paddingRight = styles.paddingRight;
  lockedBodyState = null;
  window.scrollTo(0, scrollY);
}

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wide?: boolean;
  drawer?: boolean;
  solidOverlay?: boolean;
  children: React.ReactNode;
}

const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  wide = false,
  drawer = false,
  solidOverlay = false,
  children,
}) => {
  React.useEffect(() => {
    if (!open) return;
    lockPageScroll();
    return unlockPageScroll;
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`fixed inset-x-0 top-0 z-[100] flex h-dvh ${solidOverlay ? 'bg-black/80' : 'bg-slate-950/50'} ${
      drawer
        ? 'items-end justify-center p-0 backdrop-blur-sm sm:p-4'
        : 'items-center justify-center p-4'
    }`}>
      <div
        className="fixed inset-0"
        onClick={() => onOpenChange(false)}
      />
      <div className={`relative z-10 w-full ${
        drawer ? 'max-w-xl' : wide ? 'max-w-4xl' : 'max-w-lg'
      }`}>
        {children}
      </div>
    </div>,
    document.body,
  );
};

const DialogContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    onClose?: () => void;
    drawer?: boolean;
    showCloseButton?: boolean;
  }
>(({ className, children, onClose, drawer = false, showCloseButton = true, ...props }, forwardedRef) => {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const setRef = (node: HTMLDivElement | null) => {
    contentRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drawer || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (!target.closest('[data-drawer-handle]')) return;
    const content = contentRef.current;
    if (!content) return;
    content.style.transition = 'none';
    drawerPointerState.set(content, {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTop: content.getBoundingClientRect().top,
      offset: 0,
      expanded: content.dataset.drawerExpanded === 'true',
    });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    const pointer = content ? drawerPointerState.get(content) : undefined;
    if (!content || !pointer || pointer.pointerId !== event.pointerId) return;
    const deltaY = event.clientY - pointer.startY;
    if (Math.abs(deltaY) < 6) return;
    event.preventDefault();
    if (deltaY < 0) {
      const top = Math.max(8, pointer.startTop + deltaY);
      content.style.height = `calc(100dvh - ${top}px)`;
      content.style.transform = '';
      pointer.offset = deltaY;
    } else {
      pointer.offset = deltaY;
      content.style.transform = `translateY(${deltaY}px)`;
    }
    drawerPointerState.set(content, pointer);
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    const pointer = content ? drawerPointerState.get(content) : undefined;
    if (!content || !pointer || pointer.pointerId !== event.pointerId) return;
    if (pointer.offset > 120) {
      onClose?.();
    } else if (pointer.offset < -80) {
      content.style.height = 'calc(100dvh - 8px)';
      content.dataset.drawerExpanded = 'true';
    } else if (pointer.expanded && pointer.offset > 80) {
      content.style.height = '';
      content.dataset.drawerExpanded = 'false';
    } else if (pointer.offset < 0 && !pointer.expanded) {
      content.style.height = '';
    }
    content.style.transform = '';
    content.style.transition = '';
    drawerPointerState.delete(content);
  };

  return (
    <div
      ref={setRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className={cn(
        "motion-enter relative isolate w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl duration-200 overflow-hidden max-h-[90vh] flex flex-col",
        drawer && "max-h-[calc(100dvh-env(safe-area-inset-top)-0.5rem)]",
        className
      )}
      {...props}
    >
      {drawer && (
        <div
          data-drawer-handle
          aria-hidden="true"
          className="mx-auto mb-3 flex h-5 w-12 shrink-0 touch-none cursor-grab items-center justify-center rounded-full active:cursor-grabbing"
        >
          <span className="h-1.5 w-10 rounded-full bg-slate-300" />
        </div>
      )}
      {children}
      {onClose && showCloseButton && (
        <button
          onClick={onClose}
          className="absolute right-4 top-4 inline-flex size-11 items-center justify-center rounded-lg text-slate-400 transition-[transform,background-color,color] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-px hover:bg-slate-100 hover:text-slate-600 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Tutup</span>
        </button>
      )}
    </div>
  );
});
DialogContent.displayName = "DialogContent";

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col space-y-1.5 text-left mb-4 pb-3 border-b border-slate-100",
      className
    )}
    {...props}
  />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 pt-4 border-t border-slate-100 mt-4",
      className
    )}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h2
    ref={ref}
    className={cn(
      "text-base sm:text-lg font-semibold leading-none tracking-tight text-slate-900",
      className
    )}
    {...props}
  />
));
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-xs sm:text-sm text-slate-500 mt-1", className)}
    {...props}
  />
));
DialogDescription.displayName = "DialogDescription";

export {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
