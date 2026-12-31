'use client';

import * as React from 'react';
import { Drawer as DrawerPrimitive } from '@base-ui/react/drawer';
import { cn } from '@/lib/utils';

type DrawerRootProps = React.ComponentProps<typeof DrawerPrimitive.Root>;

const Drawer: React.FC<DrawerRootProps> = ({
  snapPoints,
  defaultSnapPoint,
  snapToSequentialPoints,
  swipeDirection,
  ...props
}) => (
  <DrawerPrimitive.Root
    {...props}
    swipeDirection={swipeDirection}
    snapPoints={swipeDirection === 'right' ? snapPoints : snapPoints ?? [0.55, 0.92]}
    defaultSnapPoint={swipeDirection === 'right' ? defaultSnapPoint : defaultSnapPoint ?? 0.55}
    snapToSequentialPoints={swipeDirection === 'right' ? snapToSequentialPoints : snapToSequentialPoints ?? false}
  />
);
const DrawerTrigger = DrawerPrimitive.Trigger;
const DrawerClose = DrawerPrimitive.Close;

interface DrawerContentProps extends React.ComponentProps<typeof DrawerPrimitive.Popup> {
  side?: 'bottom' | 'right';
  showBackdrop?: boolean;
}

function DrawerContent({
  className,
  children,
  side = 'bottom',
  showBackdrop = true,
  ...props
}: DrawerContentProps) {
  const positionClass = side === 'right'
    ? 'fixed inset-y-0 right-0 z-[71] mx-0 flex h-dvh max-h-none w-[min(24rem,calc(100vw-1rem))] max-w-none flex-col overflow-y-auto rounded-l-3xl rounded-r-none border-y-0 border-r-0 border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl outline-none [transform:translateX(var(--drawer-swipe-movement-x))] transition-transform duration-300 data-ending-style:[transform:translateX(100%)] data-starting-style:[transform:translateX(100%)]'
    : 'fixed inset-x-0 bottom-0 z-[71] mx-auto flex max-h-[calc(100dvh-env(safe-area-inset-top)-0.5rem)] w-full max-w-lg flex-col overflow-y-auto rounded-t-3xl border border-slate-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl outline-none [transform:translateY(var(--drawer-swipe-movement-y))] transition-transform duration-300 data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)]';

  const viewportClass = side === 'right'
    ? 'pointer-events-none fixed inset-0 z-[71] flex justify-end'
    : 'pointer-events-none fixed inset-0 z-[71] flex items-end justify-center';

  return (
    <DrawerPrimitive.Portal keepMounted>
      {showBackdrop && <DrawerPrimitive.Backdrop className="pointer-events-auto fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-sm transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0" />}
      <DrawerPrimitive.Viewport className={viewportClass}>
        <DrawerPrimitive.Popup
          className={cn(positionClass, 'pointer-events-auto', className)}
          {...props}
        >
          {side === 'bottom' && (
            <DrawerPrimitive.SwipeArea
              swipeDirection="up"
              aria-hidden="true"
              className="mx-auto mt-2 flex h-8 w-16 shrink-0 cursor-grab touch-none items-center justify-center rounded-full active:cursor-grabbing"
            >
              <span className="h-1.5 w-10 rounded-full bg-slate-300" />
            </DrawerPrimitive.SwipeArea>
          )}
          {children}
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  );
}

function DrawerHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('border-b border-slate-100 px-5 pb-4 pt-3', className)}
      {...props}
    />
  );
}

function DrawerTitle({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Title>) {
  return (
    <DrawerPrimitive.Title
      className={cn('text-lg font-bold text-slate-900', className)}
      {...props}
    />
  );
}

function DrawerDescription({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      className={cn('mt-1 text-xs text-slate-500', className)}
      {...props}
    />
  );
}

function DrawerFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex gap-3 border-t border-slate-200 bg-white px-5 py-4', className)}
      {...props}
    />
  );
}

export {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
};
