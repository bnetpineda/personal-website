"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetActions,
  SheetBody,
  SheetContent,
  SheetCorner,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { initialFormState, type FormState } from "@/lib/finance/form-state";
import { FormSnapshots, type FormView } from "./form-dirty";

/* Form plumbing shared by every admin form (Server Action + shadcn Field). */

const FormSheetContext = createContext<{ close: () => void; markClean: () => void } | null>(null);

/** A sheet hosting a form: a bottom sheet on phones, the right-hand sheet from sm. `trigger` is any button element. */
export function FormSheet({
  trigger,
  title,
  description,
  wide,
  defaultOpen = false,
  onClosed,
  children,
}: {
  trigger: ReactElement;
  title: string;
  description?: string;
  /** For a table, which would otherwise scroll sideways. */
  wide?: boolean;
  defaultOpen?: boolean;
  onClosed?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) onClosed?.();
  };
  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <FormSheetContent title={title} description={description} wide={wide} onClose={() => change(false)}>
        {children}
      </FormSheetContent>
    </Sheet>
  );
}

/**
 * Sheet body for controlled sheets (e.g. opened from a row menu). Its form's FormFooter is the Save bar,
 * pinned to the bottom on phones. Back, Escape and ✕ close it, asking first once anything was changed.
 */
export function FormSheetContent({
  title,
  description,
  wide,
  onClose,
  onCloseAutoFocus,
  menu,
  children,
}: {
  title: string;
  /** A line of context under the title; leave it out rather than repeat the title. */
  description?: ReactNode;
  wide?: boolean;
  onClose: () => void;
  /** Controlled overlays without a SheetTrigger can restore their own invoking control. */
  onCloseAutoFocus?: ComponentProps<typeof SheetContent>["onCloseAutoFocus"];
  /** Phones only: the sheet's own "…" menu beside ✕, with what a row's menu holds on a desktop (archive, delete…). */
  menu?: ReactNode;
  children: ReactNode;
}) {
  // A change survives a stray click outside; Back, Escape and the close button ask before throwing it away.
  // Every form is snapshotted right before its first interaction (a press, a key, a click, text about to
  // go in), so selects, toggles, date pickers and checkboxes count as changes too, not only typing. Not on
  // focus: autofocus lands while the form is still mounting, before Radix fills its selects' hidden
  // inputs, and an untouched sheet would then ask before closing.
  const snapshots = useRef(new FormSnapshots());
  const content = useRef<HTMLDivElement>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const forms = (): FormView[] =>
    [...(content.current?.querySelectorAll("form") ?? [])].map((form) => ({ form, entries: () => new FormData(form).entries() }));
  const remember = () => snapshots.current.remember(forms());
  const hasTyped = () =>
    snapshots.current.changed(forms()) ||
    // A field outside any form still counts once typed into.
    [...(content.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]), textarea') ?? [])].some(
      (field) => !field.form && field.value !== field.defaultValue
    );
  return (
    <SheetContent
      ref={(node) => {
        content.current = node;
        if (!node) return;
        // Text can arrive without a key event (on-screen keyboards, autofill): snapshot just before it lands.
        node.addEventListener("beforeinput", remember, true);
        return () => node.removeEventListener("beforeinput", remember, true);
      }}
      side="auto"
      {...(description ? {} : { "aria-describedby": undefined })}
      onPointerDownCapture={remember}
      onKeyDownCapture={remember}
      className={wide ? "sm:max-w-2xl" : undefined}
      onInteractOutside={(event) => {
        if (hasTyped()) event.preventDefault();
      }}
      onEscapeKeyDown={(event) => {
        if (!hasTyped()) return;
        event.preventDefault();
        setConfirmingClose(true);
      }}
      onClickCapture={(event) => {
        remember();
        const target = event.target as Element;
        // A link to another page (an alert's account, say) closes the sheet as it navigates.
        const link = target.closest<HTMLAnchorElement>("a[href]");
        if (link && !link.target && !event.metaKey && !event.ctrlKey && !event.shiftKey && leavesPage(link)) {
          onClose();
          return;
        }
        // Only this sheet's own ✕ (not one in a sheet opened from it, like a category list).
        const close = target.closest('[data-slot="sheet-close"]');
        if (!close || close.closest('[data-slot="sheet-content"]') !== content.current || !hasTyped()) return;
        event.preventDefault();
        event.stopPropagation();
        setConfirmingClose(true);
      }}
      onCloseAutoFocus={(event) => {
        snapshots.current = new FormSnapshots();
        onCloseAutoFocus?.(event);
      }}
    >
      <SheetHeader>
        <SheetTitle>{title}</SheetTitle>
        {description && <SheetDescription>{description}</SheetDescription>}
      </SheetHeader>
      {/* The house scrollbar (shows on hover), like the dashboard panels. */}
      <SheetBody>
        <FormSheetContext.Provider value={{ close: onClose, markClean: () => snapshots.current.reset(forms()) }}>{children}</FormSheetContext.Provider>
      </SheetBody>
      {menu && <SheetCorner>{menu}</SheetCorner>}
      <AlertDialog open={confirmingClose} onOpenChange={setConfirmingClose}>
        {/*
          Focus starts on the question itself (read out with its title), not on "Keep editing": a button that opens
          focused wears its heavy keyboard ring and looks like a different kind of button. Tab reaches both answers.
        */}
        <AlertDialogContent
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus?.();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>Nothing has been saved yet.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                snapshots.current = new FormSnapshots();
                setConfirmingClose(false);
                // Past the guard: the sheet is closing for good, so nothing here should stop it.
                onClose();
              }}
            >
              Discard
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SheetContent>
  );
}

/** An internal link to a different page (not this one, not a new tab or a download). */
function leavesPage(link: HTMLAnchorElement) {
  if (link.hasAttribute("download")) return false;
  const url = new URL(link.href, window.location.href);
  return url.origin === window.location.origin && (url.pathname !== window.location.pathname || url.search !== window.location.search);
}

type Undo = () => Promise<FormState>;

/** Success/error toast; `undo` adds an "Undo" button that runs it and reports the outcome. */
export function notify(state: FormState, undo?: Undo) {
  if (!state.message) return;
  if (!state.ok) {
    toast.error(state.message);
    return;
  }
  if (!undo) {
    toast.success(state.message, { duration: 4000 });
    return;
  }
  // Undo stays up 12 seconds, and longer while the pointer is over it or keyboard focus is in it
  // (sonner only pauses on hover), so it can be reached with Alt+T and Tab.
  const testId = `undo-toast-${++undoToasts}`;
  const id = toast.success(state.message, {
    action: {
      label: "Undo",
      onClick: async () => {
        try {
          notify(await undo());
        } catch {
          toast.error("Couldn't undo — check your connection.");
        }
      },
    },
    duration: Number.POSITIVE_INFINITY,
    testId,
  });
  const expire = () => {
    const element = document.querySelector(`[data-testid="${testId}"]`);
    if (element && (element.matches(":hover") || element.contains(document.activeElement))) {
      setTimeout(expire, 2000);
      return;
    }
    toast.dismiss(id);
  };
  setTimeout(expire, UNDO_TOAST_MS);
}

const UNDO_TOAST_MS = 12_000;
let undoToasts = 0;

/**
 * useActionState + manual dispatch (no React 19 auto-reset, so typed values survive errors).
 * On success: toasts the message (with "Undo" when `undo` returns one), closes the surrounding
 * sheet (unless submitted with a `data-stay` button, for adding several in a row) and bumps `formKey`
 * so the form remounts clean. On a rejected submit, focus moves to the first field that needs fixing.
 */
export function useFormAction<S extends FormState>(
  action: (prev: S, formData: FormData) => Promise<S>,
  { undo }: { undo?: (state: S) => Undo | undefined } = {}
) {
  const sheet = useContext(FormSheetContext);
  const [formKey, setFormKey] = useState(0);
  const form = useRef<HTMLFormElement | null>(null);
  const stay = useRef(false);
  const [state, dispatch, pending] = useActionState<S, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.ok) {
      notify(result, undo?.(result));
      sheet?.markClean();
      if (!stay.current) sheet?.close();
      setFormKey((k) => k + 1);
    }
    return result;
  }, initialFormState as Awaited<S>);

  useEffect(() => {
    if (!state.errors || !form.current) return;
    const invalid = form.current.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalid?.matches("input, select, textarea, button") ? invalid : invalid?.querySelector<HTMLElement>("button"))?.focus();
  }, [state]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    form.current = event.currentTarget;
    stay.current = Boolean((event.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-stay"));
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  };

  return {
    state,
    pending,
    onSubmit,
    formKey,
    error: (name: string) => state.errors?.[name]?.[0],
  };
}

export function FormField({
  id,
  label,
  error,
  description,
  wide = false,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  description?: ReactNode;
  /** Span both columns of a two-column FieldGroup. */
  wide?: boolean;
  children: ReactNode;
}) {
  const hintId = error ? `${id}-error` : description ? `${id}-description` : undefined;
  // Screen readers read the error (or hint) with the control. The control can be any component
  // (Input, a Select trigger, a date picker button), so the link goes on whatever carries the id.
  useEffect(() => {
    const control = document.getElementById(id);
    if (!control) return;
    if (hintId) control.setAttribute("aria-describedby", hintId);
    else control.removeAttribute("aria-describedby");
  }, [id, hintId]);
  return (
    <Field data-invalid={error ? true : undefined} className={cn(wide && "sm:col-span-2")}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {error ? <FieldError id={hintId}>{error}</FieldError> : description ? <FieldDescription id={hintId}>{description}</FieldDescription> : null}
    </Field>
  );
}

/**
 * Submit row. Success is announced by a toast (the sheet closes), so only errors show here. In a sheet on a
 * phone it is the Save bar pinned to the bottom (SheetActions), so the main action is always in view.
 */
export function FormFooter({ state, pending, children, secondary }: { state: FormState; pending: boolean; children: ReactNode; secondary?: ReactNode }) {
  return (
    <SheetActions className="sm:col-span-2">
      {state.message && !state.ok && (
        <p role="status" className="mr-auto text-sm text-destructive">
          {state.message}
        </p>
      )}
      {secondary}
      <Button type="submit" disabled={pending}>
        {pending && <Spinner />}
        {children}
      </Button>
    </SheetActions>
  );
}
