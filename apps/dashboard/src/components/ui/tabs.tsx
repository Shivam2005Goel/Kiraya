"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "cn";

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-5", className)} {...props} />;
}

const TabsVariantContext = React.createContext<"pill" | "underline">("pill");

function TabsList({
  className,
  variant = "pill",
  children,
  ...props
}: TabsPrimitive.List.Props & { variant?: "pill" | "underline" }) {
  return (
    <TabsVariantContext.Provider value={variant}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(
          "relative flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          variant === "pill"
            ? "inline-flex w-fit max-w-full gap-1 rounded-2xl bg-muted/80 p-1 ring-1 ring-foreground/[0.05]"
            : "w-full gap-1 border-b border-border/80 pb-px",
          className,
        )}
        {...props}
      >
        {children}
      </TabsPrimitive.List>
    </TabsVariantContext.Provider>
  );
}

function TabsTrigger({ className, children, ...props }: TabsPrimitive.Tab.Props) {
  const variant = React.useContext(TabsVariantContext);
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-tab"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center gap-2 text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        variant === "pill"
          ? "h-9 rounded-xl px-3.5 text-muted-foreground hover:text-foreground data-active:bg-card data-active:text-foreground data-active:shadow-soft data-active:ring-1 data-active:ring-foreground/[0.06]"
          : "h-10 rounded-t-lg px-3.5 text-muted-foreground hover:text-foreground data-active:text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity data-active:after:opacity-100",
        className,
      )}
      {...props}
    >
      {children}
    </TabsPrimitive.Tab>
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-panel"
      className={cn("outline-none motion-safe:data-starting-style:opacity-0", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
