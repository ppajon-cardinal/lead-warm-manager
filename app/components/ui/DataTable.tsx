import React from "react";
import { cn } from "@/lib/utils";

export function DataTable({
  className,
  children,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table
        className={cn("w-full min-w-[640px] border-collapse text-left", className)}
        {...props}
      >
        {children}
      </table>
    </div>
  );
}

export function DataTableHead({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={cn("bg-surface-muted", className)} {...props}>
      {children}
    </thead>
  );
}

export function DataTableHeaderCell({
  className,
  children,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        "px-4 py-[10px] bg-surface-muted type-overline text-ink-subtle border-b border-border text-left",
        className
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function DataTableBody({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn("bg-surface text-ink", className)} {...props}>
      {children}
    </tbody>
  );
}

export function DataTableRow({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        "group border-t border-border first:border-t-0 hover:bg-surface-muted transition-colors duration-150",
        className
      )}
      {...props}
    >
      {children}
    </tr>
  );
}

export function DataTableCell({
  className,
  children,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn("px-4 py-3 align-middle", className)} {...props}>
      {children}
    </td>
  );
}
