import type { Ref } from "react";
import type { RoomBlock, RoomMember } from "@pluto/shared/contract";

/** Owners can remove everyone except their own entry. Members never see the action. */
export function canRemoveMember(viewerIsOwner: boolean, member: RoomMember): boolean {
  return viewerIsOwner && member.role !== "owner";
}

type RoomMembersPanelProps = {
  members: RoomMember[];
  removed: RoomBlock[];
  viewerIsOwner: boolean;
  /** The member or block whose action is in flight. Other actions wait for it. */
  busyUserId: string | null;
  notice: string;
  error: string;
  panelRef?: Ref<HTMLDivElement>;
  onRemove: (member: RoomMember) => void;
  onUnblock: (block: RoomBlock) => void;
  onLeave: () => void;
  /** Copies the group invite link. */
  onCopyLink?: () => void;
  linkCopied?: boolean;
  /** True while the bar animates out after closing. */
  closing?: boolean;
};

export function RoomMembersPanel({ members, removed, viewerIsOwner, busyUserId, notice, error, panelRef, onRemove, onUnblock, onLeave, onCopyLink, linkCopied = false, closing = false }: RoomMembersPanelProps) {
  return (
    <div className={`room-members-bar${closing ? " closing" : ""}`} ref={panelRef} tabIndex={-1} aria-hidden={closing || undefined}>
      <div className="room-members-main">
        <ul className="room-members-list" aria-label="Study group members">
          {members.length === 0 ? <li className="muted">Loading members...</li> : members.map((member) => (
            <li className="member-chip" key={member.userId}>
              <span>{member.displayName}</span>
              {member.role === "owner" ? <small>Owner</small> : null}
              {canRemoveMember(viewerIsOwner, member) ? (
                <button
                  type="button"
                  className="member-action-btn"
                  disabled={busyUserId !== null}
                  aria-label={`Remove ${member.displayName} from this study group`}
                  onClick={() => onRemove(member)}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {viewerIsOwner && removed.length > 0 ? (
          <div className="room-removed">
            <p className="room-removed-label">Removed members can rejoin only after you unblock them.</p>
            <ul className="room-members-list" aria-label="Removed members">
              {removed.map((block) => (
                <li className="member-chip member-chip-removed" key={block.userId}>
                  <span>{block.displayName}</span>
                  <button
                    type="button"
                    className="member-action-btn"
                    disabled={busyUserId !== null}
                    aria-label={`Unblock ${block.displayName} so they can join again`}
                    onClick={() => onUnblock(block)}
                  >
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {notice ? <p className="room-members-status" role="status">{notice}</p> : null}
        {error ? <p className="room-members-error" role="alert">{error}</p> : null}
      </div>
      <div className="room-members-actions">
        {onCopyLink ? <button type="button" className="room-copy-link-btn" onClick={onCopyLink}>{linkCopied ? "Link copied!" : "Invite members"}</button> : null}
        <button type="button" className="room-leave-btn" onClick={onLeave}>Leave group</button>
      </div>
    </div>
  );
}
