import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { PiFilesBold } from 'react-icons/pi';
import {
  FileText,
  FolderOpen,
  Download,
  ExternalLink,
  CornerDownRight,
  Film,
  Music,
  Image as ImageIcon,
} from 'lucide-react';
import { getAllMessageHistory } from '../utilis/APIRoutes';
import ReadableBytes from '../utilis/ReadableBytes';
import PreviewPdf from './PreviewPdf';
import PreviewImages from './PreviewImages';
import { EmptyState, ModalShell, Spinner } from './ui';

const SharedFiles = ({ currentUser }) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, media: 0, docs: 0 });
  const [senders, setSenders] = useState([]);
  const [tab, setTab] = useState('all'); // all | media | docs
  const [sharedBy, setSharedBy] = useState('all'); // all | me | <username>
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [openPdfFile, setOpenPdfFile] = useState(false);
  const [openImgFile, setOpenImgFile] = useState(false);
  const [msgId, setMsgId] = useState(undefined);

  const fetchFiles = useCallback(
    async (pageNum = 1, append = false) => {
      if (!currentUser) return;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await axios.get(getAllMessageHistory, {
          params: {
            tab,
            sharedBy,
            page: pageNum,
            limit: 24,
          },
        });
        if (res.data?.status === 200) {
          const list = Array.isArray(res.data.data) ? res.data.data : [];
          setItems((prev) => (append ? [...prev, ...list] : list));
          if (res.data.counts) setCounts(res.data.counts);
          if (Array.isArray(res.data.senders)) setSenders(res.data.senders);
          setHasMore(Boolean(res.data.hasMore));
          setPage(pageNum);
        }
      } catch (err) {
        console.error('Error fetching shared files:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [currentUser, tab, sharedBy]
  );

  useEffect(() => {
    if (open && currentUser) {
      fetchFiles(1, false);
    }
  }, [open, currentUser, fetchFiles]);

  useEffect(() => {
    if (!open) return;
    const handleFileActivity = () => {
      fetchFiles(1, false);
    };
    window.addEventListener('rq-file-activity', handleFileActivity);
    return () => window.removeEventListener('rq-file-activity', handleFileActivity);
  }, [open, fetchFiles]);

  const formatDate = (date) => {
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const handleOpenItem = (item) => {
    if (item.mediaKind === 'image') {
      setMsgId(item._id);
      setOpenImgFile(true);
    } else if (item.mediaKind === 'pdf') {
      setMsgId(item._id);
      setOpenPdfFile(true);
    } else if (item.url) {
      window.open(item.url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDownloadItem = (item) => {
    if (!item.url) return;
    const link = document.createElement('a');
    link.href = item.url;
    link.download = item.fileName || 'file';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleGoToMessage = (item) => {
    setOpen(false);
    window.dispatchEvent(
      new CustomEvent('rq-go-to-message', {
        detail: {
          messageId: item._id,
          conversationType: item.conversationType,
          conversationId: item.conversationId,
          conversationName: item.conversationName,
        },
      })
    );
  };

  const imagesForPreview = items.filter((i) => i.mediaKind === 'image');
  const pdfsForPreview = items.filter((i) => i.mediaKind === 'pdf');

  const renderThumbOrIcon = (item) => {
    if (item.mediaKind === 'image') {
      return (
        <img
          src={item.url}
          alt={item.fileName}
          className="h-10 w-10 shrink-0 rounded-lg object-cover border border-rq-line bg-rq-elevated"
        />
      );
    }
    const Icon =
      item.mediaKind === 'video'
        ? Film
        : item.mediaKind === 'audio'
        ? Music
        : item.mediaKind === 'image'
        ? ImageIcon
        : FileText;
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rq-accent-soft text-rq-accent">
        <Icon size={18} />
      </div>
    );
  };

  return (
    <>
      <div
        onClick={() => setOpen((prev) => !prev)}
        className="cursor-pointer flex flex-col gap-1"
      >
        <button
          type="button"
          className="text-black"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
        >
          <PiFilesBold fontSize="30px" className="cursor-pointer" />
        </button>
        <span className="text-black cursor-pointer self-center text-sm text-shadow-sm">
          Files
        </span>
      </div>

      <ModalShell
        open={open}
        onClose={() => setOpen(false)}
        title="Shared files"
        width="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="pb-3 border-b border-rq-line flex flex-wrap items-center justify-between gap-3">
            <div className="bg-rq-elevated rounded-lg p-1 inline-flex items-center gap-1">
              {[
                { key: 'all', label: `All (${counts.all})` },
                { key: 'media', label: `Media (${counts.media})` },
                { key: 'docs', label: `Docs (${counts.docs})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                    tab === t.key
                      ? 'bg-rq-panel text-rq-text shadow-sm'
                      : 'text-rq-muted hover:text-rq-text'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs whitespace-nowrap text-rq-muted">
                Shared by
              </span>
              <select
                className="bg-rq-elevated border border-rq-line rounded-lg h-9 px-3 text-xs text-rq-text focus:outline-none focus:border-rq-accent"
                onChange={(e) => setSharedBy(e.target.value)}
                value={sharedBy}
              >
                <option value="all">All</option>
                <option value="me">Me</option>
                {senders.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <div className="flex justify-center py-12">
              <Spinner size={24} />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="No shared files"
              hint="Files, images, audio, and documents shared in your chats will appear here"
            />
          ) : (
            <div className="space-y-2">
              {items.map((item) => (
                <div
                  key={item._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rq-line bg-rq-elevated/60 hover:bg-rq-hover px-3.5 py-2.5 transition"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {renderThumbOrIcon(item)}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-rq-text truncate">
                        {item.fileName}
                      </p>
                      <p className="text-xs text-rq-muted truncate">
                        <span>{item.fromSelf ? 'You' : item.senderName}</span>
                        <span> · </span>
                        <span className="text-rq-accent">
                          {item.conversationType === 'channel'
                            ? `#${item.conversationName}`
                            : item.conversationName}
                        </span>
                        {item.fileSize ? (
                          <span> · {ReadableBytes(item.fileSize)}</span>
                        ) : null}
                        <span> · {formatDate(item.createdAt)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenItem(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rq-panel border border-rq-line px-2.5 py-1.5 text-xs font-medium text-rq-text hover:border-rq-accent transition"
                      title="Open file"
                    >
                      <ExternalLink size={12} />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadItem(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rq-panel border border-rq-line px-2.5 py-1.5 text-xs font-medium text-rq-text hover:border-rq-accent transition"
                      title="Download file"
                    >
                      <Download size={12} />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGoToMessage(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rq-panel border border-rq-line px-2.5 py-1.5 text-xs font-medium text-rq-accent hover:border-rq-accent transition"
                      title="Go to message"
                    >
                      <CornerDownRight size={12} />
                      <span>Go to message</span>
                    </button>
                  </div>
                </div>
              ))}

              {hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchFiles(page + 1, true)}
                    className="text-xs font-medium text-rq-accent hover:underline px-4 py-2 rounded-lg bg-rq-elevated border border-rq-line"
                  >
                    {loadingMore ? 'Loading...' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}

          <PreviewPdf
            pdfs={pdfsForPreview}
            openPdfFile={openPdfFile}
            msgId={msgId}
            ClosePreviewPdf={() => setOpenPdfFile(false)}
          />
          <PreviewImages
            images={imagesForPreview}
            openImgFile={openImgFile}
            msgId={msgId}
            ClosePreviewImg={() => setOpenImgFile(false)}
          />
        </div>
      </ModalShell>
    </>
  );
};

export default SharedFiles;
