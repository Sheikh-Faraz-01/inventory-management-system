export type IconName =
  | "chat"
  | "close"
  | "plus"
  | "sidebar"
  | "search"
  | "expand"
  | "collapse"
  | "copy"
  | "check"
  | "thumbUp"
  | "thumbDown"
  | "edit"
  | "trash"
  | "refresh"
  | "paperclip"
  | "mic"
  | "send"
  | "stop"
  | "arrowDown"
  | "more"
  | "pin"
  | "download"
  | "file"
  | "image"
  | "chevronDown"
  | "sparkle"
  | "warning";

type IconProps = {
  name: IconName;
  className?: string;
};

/**
 * Small, dependency-free icon set. Every icon uses `currentColor` so the
 * widget stays themeable through CSS variables.
 */
export function Icon({ name, className = "size-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === "chat" && (
        <path d="M12 4a8 8 0 0 0-8 8c0 1.28.3 2.5.84 3.58L4 20l4.5-1.1A8 8 0 1 0 12 4Z" />
      )}
      {name === "close" && <path d="m6 6 12 12M18 6 6 18" />}
      {name === "plus" && <path d="M12 5v14M5 12h14" />}
      {name === "sidebar" && (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <path d="M9.5 4.5v15" />
        </>
      )}
      {name === "search" && (
        <>
          <circle cx="11" cy="11" r="6.25" />
          <path d="m15.6 15.6 4.4 4.4" />
        </>
      )}
      {name === "expand" && (
        <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5" />
      )}
      {name === "collapse" && (
        <path d="M4 9h5V4M20 9h-5V4M20 15h-5v5M4 15h5v5" />
      )}
      {name === "copy" && (
        <>
          <rect x="9" y="9" width="10.5" height="11" rx="2" />
          <path d="M6.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1.5" />
        </>
      )}
      {name === "check" && <path d="m5 12.5 4.5 4.5L19 7" />}
      {name === "thumbUp" && (
        <>
          <path d="M7 10.5v9H4.5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1H7Z" />
          <path d="M7 10.5 11 4a2.4 2.4 0 0 1 2.3 2.4V9h4.3a2 2 0 0 1 2 2.4l-1 6a2 2 0 0 1-2 1.6H7" />
        </>
      )}
      {name === "thumbDown" && (
        <>
          <path d="M17 13.5v-9h2.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H17Z" />
          <path d="M17 13.5 13 20a2.4 2.4 0 0 1-2.3-2.4V15H6.4a2 2 0 0 1-2-2.4l1-6A2 2 0 0 1 7.4 5H17" />
        </>
      )}
      {name === "edit" && (
        <>
          <path d="M4 20h4.2L20 8.2 15.8 4 4 15.8V20Z" />
          <path d="m13.8 6 4.2 4.2" />
        </>
      )}
      {name === "trash" && (
        <>
          <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
        </>
      )}
      {name === "refresh" && (
        <>
          <path d="M20 11a8 8 0 1 0-2.1 6.3" />
          <path d="M20 5v6h-6" />
        </>
      )}
      {name === "paperclip" && (
        <path d="m20 12-7.4 7.4a5 5 0 0 1-7.1-7.1L13 4.8a3.4 3.4 0 0 1 4.8 4.8l-7.5 7.5a1.8 1.8 0 0 1-2.6-2.6L14 8.2" />
      )}
      {name === "mic" && (
        <>
          <rect x="9.2" y="3.5" width="5.6" height="10.5" rx="2.8" />
          <path d="M6 11a6 6 0 0 0 12 0M12 17v3.2M9 20.2h6" />
        </>
      )}
      {name === "send" && <path d="M4.2 11.8 20 4l-7.8 15.8-2-6-6-2Z" />}
      {name === "stop" && (
        <rect
          x="7"
          y="7"
          width="10"
          height="10"
          rx="2"
          fill="currentColor"
          stroke="none"
        />
      )}
      {name === "arrowDown" && <path d="M12 5v13M6 12l6 6 6-6" />}
      {name === "more" && (
        <g fill="currentColor" stroke="none">
          <circle cx="5" cy="12" r="1.5" />
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="19" cy="12" r="1.5" />
        </g>
      )}
      {name === "pin" && (
        <>
          <path d="M9 4h6l-1 5.5 3 3.2H7l3-3.2L9 4Z" />
          <path d="M12 12.7V20" />
        </>
      )}
      {name === "download" && (
        <path d="M12 4v10.5M8 11l4 4 4-4M5 20h14" />
      )}
      {name === "file" && (
        <>
          <path d="M6 3.5h8l4 4v13H6v-17Z" />
          <path d="M14 3.5V8h4" />
        </>
      )}
      {name === "image" && (
        <>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <circle cx="9" cy="9.5" r="1.5" />
          <path d="m4.5 17 4.8-4.1 3.2 2.6 3-2.6 4 4.1" />
        </>
      )}
      {name === "chevronDown" && <path d="m6 9 6 6 6-6" />}
      {name === "sparkle" && (
        <path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5Z" />
      )}
      {name === "warning" && (
        <>
          <path d="M12 4 21 20H3L12 4Z" />
          <path d="M12 9.5v4.2M12 17h.01" />
        </>
      )}
    </svg>
  );
}
