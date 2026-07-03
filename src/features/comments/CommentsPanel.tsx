import { Check, Copy, CornerDownRight, Edit3, FilePlus2, ListPlus, Plus, Save, Search, Trash2, X } from "lucide-react";
import { IconButton } from "../../components/IconButton";
import { HighlightedText } from "../search/queryHighlight";
import { DEFAULT_COMMENT_SET_ID, type CommentDraft, type CommentItem, type CommentSet } from "./commentTypes";

type CommentsPanelProps = {
  comments: CommentItem[];
  commentSetDraftName: string;
  commentSets: CommentSet[];
  draft: CommentDraft;
  emptyMessage: string;
  bulkCommentStatus: string;
  bulkCommentText: string;
  copiedActionId: string | null;
  duplicateTargetCommentSetId: string;
  duplicateTargetCommentSets: CommentSet[];
  isBulkAdding: boolean;
  isDuplicateMode: boolean;
  isEditing: boolean;
  isEditingCommentSet: boolean;
  canDeleteComment: boolean;
  query: string;
  selectedCommentId: string | null;
  selectedCommentSetId: string;
  onCancel: () => void;
  onBulkCommentTextChange: (value: string) => void;
  onCancelBulkAdd: () => void;
  onCancelCommentSet: () => void;
  onCopy: (comment: CommentItem) => void;
  onDelete: () => void;
  onDeleteCommentSet: () => void;
  onDuplicate: (comment: CommentItem) => void;
  onDraftChange: (draft: CommentDraft) => void;
  onDuplicateModeChange: (isEnabled: boolean) => void;
  onEdit: (comment: CommentItem) => void;
  onNew: () => void;
  onQueryChange: (query: string) => void;
  onSave: () => void;
  onSaveBulkAdd: () => void;
  onSaveCommentSet: () => void;
  onSelect: (comment: CommentItem) => void;
  onSelectedCommentSetChange: (commentSetId: string) => void;
  onStartBulkAdd: () => void;
  onStartNewCommentSet: () => void;
  onStartRenameCommentSet: () => void;
  onCommentSetDraftNameChange: (value: string) => void;
  onDuplicateTargetCommentSetChange: (commentSetId: string) => void;
};

const getCommentPreview = (comment: CommentItem): string => {
  const body = comment.body.trim();

  if (body.length === 0) {
    return "コメント本文なし";
  }

  return body.length > 80 ? `${body.slice(0, 80)}...` : body;
};

const getCommentTooltip = (comment: CommentItem): string => {
  const body = comment.body.trim();

  return body.length === 0 ? "コメント本文なし" : body;
};

export const CommentsPanel = ({
  comments,
  commentSetDraftName,
  commentSets,
  draft,
  emptyMessage,
  bulkCommentStatus,
  bulkCommentText,
  copiedActionId,
  duplicateTargetCommentSetId,
  duplicateTargetCommentSets,
  isBulkAdding,
  isDuplicateMode,
  isEditing,
  isEditingCommentSet,
  canDeleteComment,
  query,
  selectedCommentId,
  selectedCommentSetId,
  onCancel,
  onBulkCommentTextChange,
  onCancelBulkAdd,
  onCancelCommentSet,
  onCopy,
  onDelete,
  onDeleteCommentSet,
  onDuplicate,
  onDraftChange,
  onDuplicateModeChange,
  onEdit,
  onNew,
  onQueryChange,
  onSave,
  onSaveBulkAdd,
  onSaveCommentSet,
  onSelect,
  onSelectedCommentSetChange,
  onStartBulkAdd,
  onStartNewCommentSet,
  onStartRenameCommentSet,
  onCommentSetDraftNameChange,
  onDuplicateTargetCommentSetChange
}: CommentsPanelProps) => {
  const canDeleteSelectedCommentSet = selectedCommentSetId !== DEFAULT_COMMENT_SET_ID;
  const hasDuplicateTarget = duplicateTargetCommentSets.length > 0;

  return (
  <section className="section commentPanel" aria-label="コメント検索">
    <div className="commentSetRow">
      <label className="commentSetSelectLabel">
        コメントセット
        <select
          aria-label="コメントセット"
          className="commentSetSelect"
          value={selectedCommentSetId}
          onChange={(event) => onSelectedCommentSetChange(event.target.value)}
        >
          {commentSets.map((commentSet) => (
            <option key={commentSet.id} value={commentSet.id}>
              {commentSet.name}
            </option>
          ))}
        </select>
      </label>
      <div className="commentSetActions">
        <IconButton icon={<FilePlus2 size={14} />} iconOnly label="コメントセット追加" onClick={onStartNewCommentSet} />
        <IconButton icon={<Save size={14} />} iconOnly label="コメントセット名変更" onClick={onStartRenameCommentSet} />
        <IconButton
          disabled={!canDeleteSelectedCommentSet}
          icon={<Trash2 size={14} />}
          iconOnly
          label="コメントセット削除"
          onClick={onDeleteCommentSet}
          variant="danger"
        />
        <IconButton
          aria-pressed={isDuplicateMode}
          className={isDuplicateMode ? "active" : ""}
          icon={<CornerDownRight size={14} />}
          iconOnly
          label="コメント複製モード"
          onClick={() => onDuplicateModeChange(!isDuplicateMode)}
        />
      </div>
    </div>

    {isEditingCommentSet ? (
      <div className="commentSetEditor">
        <label>
          コメントセット名
          <input
            aria-label="コメントセット名"
            value={commentSetDraftName}
            onChange={(event) => onCommentSetDraftNameChange(event.target.value)}
          />
        </label>
        <div className="buttonRow compact">
          <IconButton icon={<Save size={14} />} label="コメントセット保存" onClick={onSaveCommentSet} variant="primary" />
          <IconButton icon={<X size={14} />} label="コメントセットキャンセル" onClick={onCancelCommentSet} />
        </div>
      </div>
    ) : null}

    <div className="commentSearchRow">
      <label className="searchBox commentSearchBox">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="コメント検索"
          className="searchInput"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="コメント本文"
        />
      </label>
      <IconButton icon={<ListPlus size={14} />} iconOnly label="コメント一括追加" onClick={onStartBulkAdd} />
      <IconButton icon={<Plus size={14} />} iconOnly label="新規コメント" onClick={onNew} />
    </div>

    {bulkCommentStatus ? (
      <p className="commentBulkStatus" role="status">
        {bulkCommentStatus}
      </p>
    ) : null}

    {isBulkAdding ? (
      <div className="commentEditor commentBulkEditor">
        <label className="wide">
          コメント一括入力
          <textarea
            aria-label="コメント一括入力"
            rows={6}
            value={bulkCommentText}
            onChange={(event) => onBulkCommentTextChange(event.target.value)}
            placeholder={"1行につき1コメントとして追加します\n空行は無視されます"}
          />
        </label>
        <div className="buttonRow compact">
          <IconButton icon={<Check size={14} />} iconOnly label="追加" onClick={onSaveBulkAdd} variant="primary" />
          <IconButton icon={<X size={14} />} iconOnly label="キャンセル" onClick={onCancelBulkAdd} />
        </div>
      </div>
    ) : null}

    {isDuplicateMode ? (
      <div className="duplicateModeRow">
        {hasDuplicateTarget ? (
          <label className="duplicateTargetLabel">
            複製先
            <select
              aria-label="コメント複製先"
              value={duplicateTargetCommentSetId}
              onChange={(event) => onDuplicateTargetCommentSetChange(event.target.value)}
            >
              {duplicateTargetCommentSets.map((commentSet) => (
                <option key={commentSet.id} value={commentSet.id}>
                  {commentSet.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="emptyText duplicateTargetEmpty">複製先がありません</p>
        )}
        <IconButton icon={<X size={14} />} iconOnly label="複製モード終了" onClick={() => onDuplicateModeChange(false)} />
      </div>
    ) : null}

    <div className="commentList">
      {comments.map((comment, index) => {
        const copyActionId = `comment:${comment.id}`;
        const isCopied = copiedActionId === copyActionId;

        return (
          <div
            className={`commentRow ${isDuplicateMode ? "duplicateMode" : ""} ${comment.id === selectedCommentId ? "selected" : ""}`}
            key={comment.id}
          >
            <span className="commentIndex">{index + 1}</span>
            <IconButton
              disabled={comment.body.trim().length === 0}
              icon={isCopied ? <Check size={14} /> : <Copy size={14} />}
              iconOnly
              label={isCopied ? "コピーしました" : `コメントをコピー: ${getCommentPreview(comment)}`}
              onClick={() => onCopy(comment)}
            />
            {isDuplicateMode ? (
              <IconButton
                disabled={!hasDuplicateTarget || duplicateTargetCommentSetId === comment.commentSetId}
                icon={<CornerDownRight size={14} />}
                iconOnly
                label="このコメントを複製"
                onClick={() => onDuplicate(comment)}
              />
            ) : null}
            <button
              aria-label={`コメント: ${getCommentPreview(comment)}`}
              className="commentRowBody"
              onClick={() => onSelect(comment)}
              title={getCommentTooltip(comment)}
              type="button"
            >
              <span className="commentRowMain">
                <strong>
                  <HighlightedText text={getCommentPreview(comment)} query={query} />
                </strong>
                {comment.isFavorite ? <span className="commentFavorite">★</span> : null}
              </span>
            </button>
            <IconButton
              icon={<Edit3 size={14} />}
              iconOnly
              label="コメントを編集"
              onClick={() => onEdit(comment)}
            />
          </div>
        );
      })}
      {comments.length === 0 ? <p className="emptyText">{emptyMessage}</p> : null}
    </div>

    {isEditing ? (
      <div className="commentEditor">
        <div className="formGrid">
          <label className="wide">
            コメント本文
            <textarea
              aria-label="コメント本文"
              rows={5}
              value={draft.body}
              onChange={(event) => onDraftChange({ ...draft, body: event.target.value })}
            />
          </label>
          <div className="commentEditorFooter wide">
            <button
              aria-label={draft.isFavorite ? "お気に入りを解除" : "お気に入りにする"}
              aria-pressed={draft.isFavorite}
              className={`favoriteStarButton ${draft.isFavorite ? "active" : ""}`}
              onClick={() => onDraftChange({ ...draft, isFavorite: !draft.isFavorite })}
              type="button"
            >
              {draft.isFavorite ? "★" : "☆"}
            </button>
          </div>
        </div>
        <div className="buttonRow compact">
          <IconButton icon={<Save size={14} />} iconOnly label="コメントを保存" onClick={onSave} variant="primary" />
          <IconButton
            disabled={!canDeleteComment}
            icon={<Trash2 size={14} />}
            iconOnly
            label="コメントを削除"
            onClick={onDelete}
            variant="danger"
          />
          <IconButton icon={<X size={14} />} iconOnly label="キャンセル" onClick={onCancel} />
        </div>
      </div>
    ) : null}
  </section>
  );
};
