import { randomUUID } from 'node:crypto';
import type {
  ApiErrorCode,
  ClubChatMessageRecord,
  DirectMessageRecord,
  ErrorParams,
  UserPresenceRecord,
  UserPresenceStatus
} from '@legacyx/core';

export type { ClubChatMessageRecord, DirectMessageRecord, UserPresenceRecord, UserPresenceStatus };

export const CLUB_CHAT_HISTORY_LIMIT = 150;
export const MAX_SOCIAL_MESSAGE_LENGTH = 400;

export class PresenceAndSocialService {
  private readonly presenceByUserId = new Map<string, UserPresenceRecord>();
  private readonly clubHistoryByClubId = new Map<string, ClubChatMessageRecord[]>();
  private readonly blockedByUserId = new Map<string, Set<string>>();
  private readonly friendsByUserId = new Map<string, Set<string>>();
  private readonly clubIdByUserId = new Map<string, string>();

  public updatePresence(
    record: Omit<UserPresenceRecord, 'updatedAt'>,
    nowMs: number = Date.now()
  ): UserPresenceRecord {
    const clean: UserPresenceRecord = {
      userId: record.userId,
      username: record.username,
      status: record.status,
      ...(record.roomId ? { roomId: record.roomId } : {}),
      ...(record.roomName ? { roomName: record.roomName } : {}),
      ...(typeof record.isLocked === 'boolean' ? { isLocked: record.isLocked } : {}),
      ...(typeof record.isFull === 'boolean' ? { isFull: record.isFull } : {}),
      updatedAt: nowMs
    };
    this.presenceByUserId.set(record.userId, clean);
    return clean;
  }

  public removePresence(userId: string): boolean {
    return this.presenceByUserId.delete(userId);
  }

  public getPresence(userId: string): UserPresenceRecord | null {
    return this.presenceByUserId.get(userId) ?? null;
  }

  public listOnlinePresences(userIds?: string[]): UserPresenceRecord[] {
    if (!userIds || userIds.length === 0) {
      return Array.from(this.presenceByUserId.values());
    }
    const out: UserPresenceRecord[] = [];
    for (const id of userIds) {
      const rec = this.presenceByUserId.get(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  public setUserFriends(userId: string, friendIds: string[]): void {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return;
    const prev = this.friendsByUserId.get(cleanUserId);
    const next = new Set<string>();
    for (const rawId of friendIds) {
      const cleanId = String(rawId || '').trim();
      if (cleanId && cleanId !== cleanUserId) {
        next.add(cleanId);
      }
    }
    // Only remove the reciprocal edge for friends that this user explicitly dropped
    if (prev) {
      for (const oldFriendId of prev) {
        if (!next.has(oldFriendId)) {
          const otherSet = this.friendsByUserId.get(oldFriendId);
          if (otherSet) {
            otherSet.delete(cleanUserId);
            if (otherSet.size === 0) {
              this.friendsByUserId.delete(oldFriendId);
            }
          }
        }
      }
    }
    for (const friendId of next) {
      let otherSet = this.friendsByUserId.get(friendId);
      if (!otherSet) {
        otherSet = new Set<string>();
        this.friendsByUserId.set(friendId, otherSet);
      }
      otherSet.add(cleanUserId);
    }
    if (next.size === 0) {
      this.friendsByUserId.delete(cleanUserId);
    } else {
      this.friendsByUserId.set(cleanUserId, next);
    }
  }

  public areFriends(userA: string, userB: string): boolean {
    if (!userA || !userB || userA === userB) return false;
    return Boolean(
      this.friendsByUserId.get(userA)?.has(userB) || this.friendsByUserId.get(userB)?.has(userA)
    );
  }

  public setUserClub(userId: string, clubId: string | null | undefined): void {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return;
    const cleanClubId = typeof clubId === 'string' ? clubId.trim() : '';
    if (cleanClubId) {
      this.clubIdByUserId.set(cleanUserId, cleanClubId);
    } else {
      this.clubIdByUserId.delete(cleanUserId);
    }
  }

  public syncClubMembers(clubId: string, activeMemberIds: Iterable<string>): void {
    const cleanClubId = String(clubId || '').trim();
    if (!cleanClubId) return;
    const activeSet = new Set<string>();
    for (const rawId of activeMemberIds) {
      const cleanId = String(rawId || '').trim();
      if (cleanId) {
        activeSet.add(cleanId);
        this.clubIdByUserId.set(cleanId, cleanClubId);
      }
    }
    for (const [uid, mappedClubId] of this.clubIdByUserId.entries()) {
      if (mappedClubId === cleanClubId && !activeSet.has(uid)) {
        this.clubIdByUserId.delete(uid);
      }
    }
  }

  public areClubmates(userA: string, userB: string): boolean {
    if (!userA || !userB || userA === userB) return false;
    const clubA = this.clubIdByUserId.get(userA);
    if (!clubA) return false;
    return clubA === this.clubIdByUserId.get(userB);
  }

  public canViewPresence(viewerUserId: string, subjectUserId: string): boolean {
    if (!viewerUserId || !subjectUserId || viewerUserId === subjectUserId) return false;
    if (this.isBlockedEitherWay(viewerUserId, subjectUserId)) return false;
    return (
      this.areFriends(viewerUserId, subjectUserId) || this.areClubmates(viewerUserId, subjectUserId)
    );
  }

  public sanitizePresenceForViewer(
    record: UserPresenceRecord,
    allowLockedRoomDetails: boolean = false
  ): UserPresenceRecord {
    if (!record.isLocked || allowLockedRoomDetails) {
      return { ...record };
    }
    const { roomId: _roomId, roomName: _roomName, ...redacted } = record;
    return redacted;
  }

  public listVisiblePresences(
    viewerUserId: string,
    canSeeLockedRoom?: (record: UserPresenceRecord) => boolean
  ): UserPresenceRecord[] {
    if (!viewerUserId) return [];
    const out: UserPresenceRecord[] = [];
    for (const rec of this.presenceByUserId.values()) {
      if (!this.canViewPresence(viewerUserId, rec.userId)) continue;
      out.push(this.sanitizePresenceForViewer(rec, Boolean(canSeeLockedRoom?.(rec))));
    }
    return out;
  }

  public getDefaultPresenceTargets(userId: string): string[] {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId) return [];
    const targets = new Set<string>();
    const friends = this.friendsByUserId.get(cleanUserId);
    if (friends) {
      for (const friendId of friends) {
        if (
          friendId &&
          friendId !== cleanUserId &&
          !this.isBlockedEitherWay(cleanUserId, friendId)
        ) {
          targets.add(friendId);
        }
      }
    }
    const myClub = this.clubIdByUserId.get(cleanUserId);
    if (myClub) {
      for (const [uid, clubId] of this.clubIdByUserId.entries()) {
        if (
          clubId === myClub &&
          uid !== cleanUserId &&
          !this.isBlockedEitherWay(cleanUserId, uid)
        ) {
          targets.add(uid);
        }
      }
    }
    return Array.from(targets);
  }

  public setUserBlocks(userId: string, blockedIds: string[]): void {
    this.blockedByUserId.set(userId, new Set(blockedIds));
  }

  public addBlock(userId: string, targetId: string): void {
    let set = this.blockedByUserId.get(userId);
    if (!set) {
      set = new Set();
      this.blockedByUserId.set(userId, set);
    }
    set.add(targetId);
  }

  public removeBlock(userId: string, targetId: string): void {
    this.blockedByUserId.get(userId)?.delete(targetId);
  }

  public isBlockedEitherWay(userA: string, userB: string): boolean {
    if (this.blockedByUserId.get(userA)?.has(userB)) return true;
    if (this.blockedByUserId.get(userB)?.has(userA)) return true;
    return false;
  }

  public canSendDirectMessage(opts: {
    senderId: string;
    receiverId: string;
    receiverAllowDmFrom: 'all' | 'friends' | 'none';
    areFriends: boolean;
    content: string;
  }): {
    ok: boolean;
    error?: string;
    error_code?: ApiErrorCode;
    error_params?: ErrorParams;
    cleanContent?: string;
  } {
    if (!opts.senderId || !opts.receiverId || opts.senderId === opts.receiverId) {
      return { ok: false, error_code: 'DM_INVALID_RECIPIENT', error: 'Destinatario inválido.' };
    }
    if (this.isBlockedEitherWay(opts.senderId, opts.receiverId)) {
      return {
        ok: false,
        error_code: 'DM_BLOCKED',
        error: 'No puedes enviar mensajes privados a este usuario.'
      };
    }
    if (opts.receiverAllowDmFrom === 'none') {
      return {
        ok: false,
        error_code: 'DM_DISABLED',
        error: 'Este jugador no acepta mensajes privados.'
      };
    }
    if (opts.receiverAllowDmFrom === 'friends' && !opts.areFriends) {
      return {
        ok: false,
        error_code: 'DM_FRIENDS_ONLY',
        error: 'Este jugador solo recibe mensajes privados de amigos.'
      };
    }
    const clean = String(opts.content ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim();
    if (!clean || clean.length > MAX_SOCIAL_MESSAGE_LENGTH) {
      return {
        ok: false,
        error_code: 'DM_INVALID_MESSAGE',
        error_params: { maxLength: MAX_SOCIAL_MESSAGE_LENGTH },
        error: `El mensaje debe tener entre 1 y ${MAX_SOCIAL_MESSAGE_LENGTH} caracteres.`
      };
    }
    return { ok: true, cleanContent: clean };
  }

  public seedClubHistory(clubId: string, messages: ClubChatMessageRecord[]): void {
    this.clubHistoryByClubId.set(clubId, messages.slice(-CLUB_CHAT_HISTORY_LIMIT));
  }

  public getClubHistory(clubId: string): ClubChatMessageRecord[] {
    return [...(this.clubHistoryByClubId.get(clubId) ?? [])];
  }

  public publishClubMessage(
    clubId: string,
    sender: {
      userId: string;
      username: string;
      role?: string;
      avatarUrl?: string | null;
      avatarPresetId?: string;
      frameId?: string;
      tagId?: string | null;
    },
    rawContent: string,
    nowMs: number = Date.now()
  ):
    | { ok: true; message: ClubChatMessageRecord }
    | { ok: false; error: string; error_code: ApiErrorCode; error_params?: ErrorParams } {
    if (!clubId || !sender.userId) {
      return {
        ok: false,
        error_code: 'CLUB_NOT_IN_CLUB',
        error: 'Debes pertenecer a un club para usar el chat de club.'
      };
    }
    const clean = String(rawContent ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim();
    if (!clean || clean.length > MAX_SOCIAL_MESSAGE_LENGTH) {
      return {
        ok: false,
        error_code: 'CLUB_CHAT_INVALID_MESSAGE',
        error_params: { maxLength: MAX_SOCIAL_MESSAGE_LENGTH },
        error: `El mensaje debe tener entre 1 y ${MAX_SOCIAL_MESSAGE_LENGTH} caracteres.`
      };
    }
    const msg: ClubChatMessageRecord = {
      id: randomUUID(),
      clubId,
      senderId: sender.userId,
      senderUsername: sender.username,
      senderRole: sender.role,
      senderAvatarUrl: sender.avatarUrl ?? null,
      senderAvatarPresetId: sender.avatarPresetId ?? 'preset_cyber_01',
      senderFrameId: sender.frameId ?? 'frame_default',
      senderTagId: sender.tagId ?? null,
      content: clean,
      createdAt: nowMs
    };
    const arr = this.clubHistoryByClubId.get(clubId) ?? [];
    arr.push(msg);
    if (arr.length > CLUB_CHAT_HISTORY_LIMIT) {
      arr.splice(0, arr.length - CLUB_CHAT_HISTORY_LIMIT);
    }
    this.clubHistoryByClubId.set(clubId, arr);
    return { ok: true, message: msg };
  }
}
