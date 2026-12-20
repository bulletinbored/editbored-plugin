(function() {
    'use strict';

    // Boot data is provided via the #editbored-boot element (data-* attributes)
    // instead of an inline script, so it works under strict CSP.
    var bootEl = document.getElementById('editbored-boot');
    var ebBoot = bootEl ? {
        users: bootEl.getAttribute('data-users'),
        uploadUrl: bootEl.getAttribute('data-upload-url'),
        csrfToken: bootEl.getAttribute('data-csrf-token'),
        i18n: bootEl.getAttribute('data-i18n'),
        labelReply: bootEl.getAttribute('data-label-reply')
    } : {};
    var I18N_DEFAULTS = {
        placeholder: 'Start writing…',
        back_to_rich: 'Back to rich text',
        bold: 'Bold',
        italic: 'Italic',
        strikethrough: 'Strikethrough',
        bullet_list: 'Bullet list',
        numbered_list: 'Numbered list',
        code: 'Inline code',
        codeblock: 'Code block',
        quote: 'Quote',
        link: 'Link',
        mention: 'Mention',
        image: 'Image',
        enter_url: 'Enter URL:',
        upload_not_configured: 'Image upload not configured',
        upload_failed: 'Upload failed',
        network_error: 'Network error',
        remove_preview: 'Remove preview',
        more: 'More',
        formatting: 'Formatting',
        close: 'Close',
        editor: 'Editor',
        post: 'Post',
        group_text: 'Text',
        group_lists: 'Lists & blocks',
        group_insert: 'Insert',
        group_code: 'Code',
        group_view: 'View',
        markdown_view: 'Markdown view'
    };
    var I18N = {};
    try {
        I18N = ebBoot.i18n ? JSON.parse(ebBoot.i18n) : {};
    } catch (e) {
        I18N = {};
    }
    Object.keys(I18N_DEFAULTS).forEach(function(k) {
        if (!I18N[k]) I18N[k] = I18N_DEFAULTS[k];
    });
    var USERS = [];
    try { USERS = ebBoot.users ? JSON.parse(ebBoot.users) : []; } catch (e) { USERS = []; }
    var UPLOAD_URL = ebBoot.uploadUrl || '';
    var CSRF = ebBoot.csrfToken || '';

    // Strip dangerous markup from rendered HTML (defence in depth alongside the
    // server-side sanitizer). marked does not sanitize output by default.
    function sanitizeRendered(html) {
        var tpl = document.createElement('template');
        tpl.innerHTML = html;
        var walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_ELEMENT, null, false);
        var nodes = [];
        var n;
        while ((n = walker.nextNode())) { nodes.push(n); }
        nodes.forEach(function (el) {
            var tag = el.tagName.toLowerCase();
            if (tag === 'script' || tag === 'style' || tag === 'object' || tag === 'embed' || tag === 'form') {
                el.parentNode && el.parentNode.removeChild(el);
                return;
            }
            if (tag === 'iframe') {
                // Keep only known embed hosts (defence in depth with the server).
                var src = (el.getAttribute('src') || '');
                try {
                    var host = new URL(src, location.href).hostname.toLowerCase();
                    var okHosts = ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com',
                        'youtube-nocookie.com', 'platform.twitter.com',
                        'www.facebook.com', 'facebook.com', 'www.instagram.com', 'instagram.com'];
                    if (okHosts.indexOf(host) === -1) {
                        el.parentNode && el.parentNode.removeChild(el);
                        return;
                    }
                } catch (e) {
                    el.parentNode && el.parentNode.removeChild(el);
                    return;
                }
            }
            Array.prototype.slice.call(el.attributes).forEach(function (attr) {
                var name = attr.name.toLowerCase();
                var val = (attr.value || '').replace(/\s+/g, '').toLowerCase();
                // Drop inline styles (CSS-based overlay/phishing attacks) and ids
                // (avoid DOM clashes / anchored overrides). Kept as defence in
                // depth even though the server already strips style attributes.
                if (name === 'style' || name === 'id') {
                    el.removeAttribute(attr.name);
                    return;
                }
                if (name.indexOf('on') === 0) {
                    el.removeAttribute(attr.name);
                } else if ((name === 'href' || name === 'src') &&
                    (val.indexOf('javascript:') === 0 || val.indexOf('data:') === 0 || val.indexOf('vbscript:') === 0)) {
                    el.removeAttribute(attr.name);
                }
            });
            if (tag === 'a') {
                el.setAttribute('rel', 'noopener noreferrer');
                if (el.getAttribute('target') === '_blank') {
                    el.setAttribute('rel', 'noopener noreferrer');
                }
            }
        });
        return tpl.innerHTML;
    }

    var icons = {
        bold: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path></svg>',
        italic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="4" x2="10" y2="4"></line><line x1="14" y1="20" x2="5" y2="20"></line><line x1="15" y1="4" x2="9" y2="20"></line></svg>',
        strikethrough: '<svg viewBox="0 0 20 20" fill="currentColor" height="16" width="16"><path d="M5.83 7.435a4.11 4.11 0 01-.26-1.473 3.906 3.906 0 01.547-2.077A3.65 3.65 0 017.647 2.5a5.027 5.027 0 012.267-.489 4.888 4.888 0 012.837.8c.46.312.866.698 1.2 1.143a.79.79 0 01-.366 1.188 1.391 1.391 0 01-1.43-.457 3.435 3.435 0 00-.968-.674A3 3 0 008.7 4c-.37.171-.686.442-.912.782A2.132 2.132 0 007.441 6a2.299 2.299 0 00.454 1.441L5.83 7.435zM18 8.998H2a.9.9 0 100 1.799h8.4c.3.116.565.227.791.332.469.23.89.545 1.243.928a2.199 2.199 0 01.611 1.583c.005.478-.134.947-.4 1.345a2.74 2.74 0 01-1.068.938 3.243 3.243 0 01-2.9-.005 3.447 3.447 0 01-1.126-.928 4.062 4.062 0 01-.34-.5.951.951 0 10-1.632.975 5.666 5.666 0 002.344 2.043c.701.334 1.47.505 2.246.5a5.052 5.052 0 002.353-.562 4.48 4.48 0 001.743-1.578 4.136 4.136 0 00.653-2.288 3.628 3.628 0 00-.781-2.39 6.709 6.709 0 00-.351-.39h4.213a.902.902 0 000-1.802z"></path></svg>',
        ul: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><circle cx="4" cy="6" r="1" fill="currentColor"></circle><circle cx="4" cy="12" r="1" fill="currentColor"></circle><circle cx="4" cy="18" r="1" fill="currentColor"></circle></svg>',
        ol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="10" y1="6" x2="21" y2="6"></line><line x1="10" y1="12" x2="21" y2="12"></line><line x1="10" y1="18" x2="21" y2="18"></line><text x="3" y="8" font-size="8" fill="currentColor" stroke="none">1</text><text x="3" y="14" font-size="8" fill="currentColor" stroke="none">2</text><text x="3" y="20" font-size="8" fill="currentColor" stroke="none">3</text></svg>',
        link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
        image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
        code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>',
        codeblock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><polyline points="8 8 8 16"></polyline><polyline points="16 8 16 16"></polyline><line x1="10" y1="12" x2="14" y2="12"></line></svg>',
        quote: '<span class="editbored-icon-quote">"</span>',
        mention: '<span class="editbored-icon-mention">@</span>',
        markdown: '<svg viewBox="0 0 208 128" class="editbored-icon-markdown"><path d="M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0l-30-33h20V30h20v35h20z" fill="currentColor" fill-rule="evenodd"/></svg>',
        more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="19" cy="12" r="2"></circle></svg>'
    };

    var toolbarGroups = [
        {
            key: 'text',
            labelKey: 'group_text',
            advanced: false,
            items: [
                { cmd: 'bold', icon: 'bold', labelKey: 'bold', shortcut: 'Ctrl+B' },
                { cmd: 'italic', icon: 'italic', labelKey: 'italic', shortcut: 'Ctrl+I' },
                { cmd: 'strikethrough', icon: 'strikethrough', labelKey: 'strikethrough', shortcut: 'Ctrl+Shift+X', advanced: true }
            ]
        },
        {
            key: 'lists',
            labelKey: 'group_lists',
            advanced: true,
            items: [
                { cmd: 'ul', icon: 'ul', labelKey: 'bullet_list', shortcut: 'Ctrl+Shift+8' },
                { cmd: 'ol', icon: 'ol', labelKey: 'numbered_list', shortcut: 'Ctrl+Shift+7' },
                { cmd: 'quote', icon: 'quote', labelKey: 'quote', shortcut: 'Ctrl+Shift+Q' }
            ]
        },
        {
            key: 'insert',
            labelKey: 'group_insert',
            advanced: false,
            items: [
                { cmd: 'link', icon: 'link', labelKey: 'link', shortcut: 'Ctrl+K' },
                { cmd: 'image', icon: 'image', labelKey: 'image' },
                { cmd: 'mention', icon: 'mention', labelKey: 'mention' }
            ]
        },
        {
            key: 'code',
            labelKey: 'group_code',
            advanced: true,
            items: [
                { cmd: 'code', icon: 'code', labelKey: 'code', shortcut: 'Ctrl+E' },
                { cmd: 'codeblock', icon: 'codeblock', labelKey: 'codeblock', shortcut: 'Ctrl+Shift+E' }
            ]
        },
        {
            key: 'view',
            labelKey: 'group_view',
            advanced: true,
            items: [
                { cmd: 'markdown', icon: 'markdown', labelKey: 'markdown_view', shortcut: 'Ctrl+Shift+M' }
            ]
        }
    ];

    function itemLabel(item) {
        return I18N[item.labelKey] || item.labelKey;
    }

    function itemTitle(item) {
        var label = itemLabel(item);
        return item.shortcut ? label + ' (' + item.shortcut + ')' : label;
    }

    function isMarkdownVisible(el) {
        return !!el && el.style.display === 'block';
    }

    function shortcutCommand(e) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
        var code = e.code || '';
        var key = (e.key || '').toLowerCase();
        if (e.shiftKey) {
            if (code === 'KeyX' || key === 'x') return 'strikethrough';
            if (code === 'Digit7' || key === '7') return 'ol';
            if (code === 'Digit8' || key === '8') return 'ul';
            if (code === 'KeyQ' || key === 'q') return 'quote';
            if (code === 'KeyE' || key === 'e') return 'codeblock';
            if (code === 'KeyM' || key === 'm') return 'markdown';
            return null;
        }
        if (code === 'KeyB' || key === 'b') return 'bold';
        if (code === 'KeyI' || key === 'i') return 'italic';
        if (code === 'KeyK' || key === 'k') return 'link';
        if (code === 'KeyE' || key === 'e') return 'code';
        return null;
    }

    var mentionDropdown = null;
    var activeMentionEditor = null;
    var markdownMode = {};
    var activeMobileWrap = null;
    var bodyLocked = false;
    var scrollLockY = 0;

    function isMobileView() {
        return !!(window.matchMedia && window.matchMedia('(max-width: 767.98px)').matches);
    }

    function lockBodyScroll() {
        if (bodyLocked) return;
        scrollLockY = window.scrollY || document.documentElement.scrollTop || 0;
        bodyLocked = true;
        document.body.style.top = (-scrollLockY) + 'px';
        document.documentElement.classList.add('editbored-mobile-lock');
        document.body.classList.add('editbored-mobile-lock');
    }

    function unlockBodyScroll() {
        if (!bodyLocked) return;
        bodyLocked = false;
        document.documentElement.classList.remove('editbored-mobile-lock');
        document.body.classList.remove('editbored-mobile-lock');
        document.body.style.top = '';
        void document.body.offsetHeight;
        var htmlEl = document.documentElement;
        var prevBehavior = htmlEl.style.scrollBehavior;
        htmlEl.style.scrollBehavior = 'auto';
        window.scrollTo(0, scrollLockY);
        htmlEl.style.scrollBehavior = prevBehavior;
    }

    function syncMobileViewport() {
        if (!activeMobileWrap || !activeMobileWrap.classList.contains('editbored-mobile-open')) return;
        var vv = window.visualViewport;
        if (!vv) return;
        activeMobileWrap.style.top = vv.offsetTop + 'px';
        activeMobileWrap.style.height = vv.height + 'px';
    }

    function openMobileComposer(wrap) {
        if (!isMobileView()) return;
        if (activeMobileWrap && activeMobileWrap !== wrap) {
            closeMobileComposer(activeMobileWrap);
        }
        if (wrap.classList.contains('editbored-mobile-open')) return;
        wrap.classList.add('editbored-mobile-open');
        activeMobileWrap = wrap;
        lockBodyScroll();
        syncMobileViewport();
    }

    function closeMobileSheet(wrap) {
        if (!wrap) return;
        var sheet = wrap.querySelector('.editbored-mobile-sheet');
        if (!sheet) return;
        sheet.classList.remove('open');
        sheet.setAttribute('hidden', '');
        sheet.setAttribute('aria-hidden', 'true');
    }

    function openMobileSheet(wrap) {
        if (!wrap) return;
        var sheet = wrap.querySelector('.editbored-mobile-sheet');
        if (!sheet) return;
        sheet.removeAttribute('hidden');
        sheet.classList.add('open');
        sheet.setAttribute('aria-hidden', 'false');
    }

    function closeMobileComposer(wrap) {
        if (!wrap || !wrap.classList.contains('editbored-mobile-open')) return;
        closeMobileSheet(wrap);
        wrap.classList.remove('editbored-mobile-open');
        wrap.style.top = '';
        wrap.style.height = '';
        if (activeMobileWrap === wrap) activeMobileWrap = null;
        if (mentionDropdown) closeMentionDropdown();
        var focused = document.activeElement;
        if (focused && wrap.contains(focused) && typeof focused.blur === 'function') {
            focused.blur();
        }
        unlockBodyScroll();
    }

    function getComposerTitle(form) {
        if (form) {
            if (form.closest('details.post-reply') || form.classList.contains('nested-reply-form')) {
                return ebBoot.labelReply || 'Reply';
            }
            var section = form.closest('.reply-box, .panel, section');
            if (section) {
                var heading = section.querySelector('.reply-title, h1, h2');
                if (heading && heading.textContent.trim()) {
                    return heading.textContent.trim();
                }
            }
        }
        var pageTitle = document.querySelector('.page-title');
        if (pageTitle && pageTitle.textContent.trim()) {
            return pageTitle.textContent.trim();
        }
        return I18N.editor;
    }

    function getComposerSubmitButton(form) {
        if (!form) return null;
        return form.querySelector('button[type="submit"], input[type="submit"]');
    }

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncMobileViewport);
        window.visualViewport.addEventListener('scroll', syncMobileViewport);
    }
    window.addEventListener('resize', function() {
        if (!isMobileView() && activeMobileWrap) {
            closeMobileComposer(activeMobileWrap);
        } else {
            syncMobileViewport();
        }
    });

    function findTextareas() {
        return Array.from(document.querySelectorAll('textarea')).filter(function(el) {
            return !el.closest('.editbored-wrap');
        });
    }

    function wrapTextarea(ta) {
        if (ta.closest('.editbored-wrap')) return;

        var form = ta.closest('form');
        var wrap = document.createElement('div');
        wrap.className = 'editbored-wrap';

        var toolbar = document.createElement('div');
        toolbar.className = 'editbored-toolbar';
        toolbar.setAttribute('role', 'toolbar');
        toolbar.setAttribute('aria-label', I18N.formatting);
        toolbarGroups.forEach(function(group) {
            var groupEl = document.createElement('div');
            groupEl.className = 'editbored-toolbar-group' + (group.advanced ? ' editbored-toolbar-group--advanced' : '');
            groupEl.setAttribute('role', 'group');
            groupEl.setAttribute('aria-label', I18N[group.labelKey] || group.labelKey);
            group.items.forEach(function(item) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'editbored-toolbar-btn' + ((group.advanced || item.advanced) ? ' editbored-btn-advanced' : '');
                btn.setAttribute('data-cmd', item.cmd);
                btn.setAttribute('aria-label', itemLabel(item));
                btn.title = itemTitle(item);
                btn.innerHTML = icons[item.icon] || item.icon;
                groupEl.appendChild(btn);
            });
            toolbar.appendChild(groupEl);
        });
        var moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'editbored-toolbar-btn editbored-more-btn';
        moreBtn.setAttribute('aria-label', I18N.more);
        moreBtn.title = I18N.more;
        moreBtn.innerHTML = icons.more;
        toolbar.appendChild(moreBtn);

        var mobileBar = document.createElement('div');
        mobileBar.className = 'editbored-mobile-bar';
        var mobileClose = document.createElement('button');
        mobileClose.type = 'button';
        mobileClose.className = 'editbored-mobile-close';
        mobileClose.textContent = '\u2715';
        mobileClose.setAttribute('aria-label', I18N.close);
        var mobileTitle = document.createElement('div');
        mobileTitle.className = 'editbored-mobile-title';
        mobileTitle.textContent = getComposerTitle(form);
        var mobileSubmit = document.createElement('button');
        mobileSubmit.type = 'button';
        mobileSubmit.className = 'editbored-mobile-submit';
        var submitSource = getComposerSubmitButton(form);
        mobileSubmit.textContent = submitSource
            ? (submitSource.textContent.trim() || submitSource.getAttribute('value') || (ebBoot.labelReply || I18N.post))
            : (ebBoot.labelReply || I18N.post);
        if (!submitSource && !(form && typeof form.requestSubmit === 'function')) {
            mobileSubmit.hidden = true;
        }
        mobileBar.appendChild(mobileClose);
        mobileBar.appendChild(mobileTitle);
        mobileBar.appendChild(mobileSubmit);

        var editor = document.createElement('div');
        editor.className = 'editbored-editor';
        editor.contentEditable = 'true';
        editor.setAttribute('data-placeholder', I18N.placeholder);

        var markdownDisplay = document.createElement('textarea');
        markdownDisplay.className = 'editbored-markdown-display';
        markdownDisplay.style.background = '#fff';
        markdownDisplay.style.backgroundColor = '#fff';
        markdownDisplay.readOnly = true;

        var backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'editbored-back-to-rich';
        backBtn.textContent = I18N.back_to_rich;
        backBtn.addEventListener('click', function() {
            toggleMarkdownView(editor, markdownDisplay);
        });

        var progress = document.createElement('div');
        progress.className = 'editbored-progress';
        var progressBar = document.createElement('div');
        progressBar.className = 'editbored-progress-bar';
        progress.appendChild(progressBar);

        var sheet = document.createElement('div');
        sheet.className = 'editbored-mobile-sheet';
        var sheetBackdrop = document.createElement('div');
        sheetBackdrop.className = 'editbored-mobile-sheet-backdrop';
        var sheetPanel = document.createElement('div');
        sheetPanel.className = 'editbored-mobile-sheet-panel';
        sheetPanel.setAttribute('role', 'dialog');
        sheetPanel.setAttribute('aria-modal', 'true');
        sheetPanel.setAttribute('aria-label', I18N.formatting);
        var sheetHead = document.createElement('div');
        sheetHead.className = 'editbored-mobile-sheet-head';
        var sheetHeading = document.createElement('span');
        sheetHeading.className = 'editbored-mobile-sheet-title';
        sheetHeading.textContent = I18N.formatting;
        var sheetClose = document.createElement('button');
        sheetClose.type = 'button';
        sheetClose.className = 'editbored-mobile-sheet-close';
        sheetClose.textContent = '\u2715';
        sheetClose.setAttribute('aria-label', I18N.close);
        sheetHead.appendChild(sheetHeading);
        sheetHead.appendChild(sheetClose);
        sheetPanel.appendChild(sheetHead);
        var sheetBody = document.createElement('div');
        sheetBody.className = 'editbored-mobile-sheet-body';
        toolbarGroups.forEach(function(group) {
            var section = document.createElement('div');
            section.className = 'editbored-mobile-sheet-group';
            var label = document.createElement('div');
            label.className = 'editbored-mobile-sheet-label';
            label.textContent = I18N[group.labelKey] || group.labelKey;
            section.appendChild(label);
            var grid = document.createElement('div');
            grid.className = 'editbored-mobile-sheet-grid';
            group.items.forEach(function(item) {
                var itemBtn = document.createElement('button');
                itemBtn.type = 'button';
                itemBtn.className = 'editbored-sheet-item';
                itemBtn.setAttribute('data-cmd', item.cmd);
                itemBtn.innerHTML = '<span class="editbored-sheet-icon">' + (icons[item.icon] || '') + '</span>'
                    + '<span class="editbored-sheet-text">' + escapeHtml(itemLabel(item)) + '</span>';
                grid.appendChild(itemBtn);
            });
            section.appendChild(grid);
            sheetBody.appendChild(section);
        });
        sheetPanel.appendChild(sheetBody);
        sheet.appendChild(sheetBackdrop);
        sheet.appendChild(sheetPanel);
        sheet.setAttribute('hidden', '');
        sheet.setAttribute('aria-hidden', 'true');

        wrap.appendChild(mobileBar);
        wrap.appendChild(editor);
        wrap.appendChild(markdownDisplay);
        wrap.appendChild(toolbar);
        wrap.appendChild(backBtn);
        wrap.appendChild(progress);
        wrap.appendChild(sheet);

        ta.parentNode.insertBefore(wrap, ta);
        wrap.appendChild(ta);
        ta.style.display = 'none';

        if (ta.value) {
            // Content is always Markdown (user HTML is never stored). Parse it
            // for the rich-text preview; if marked is not ready yet, show text.
            if (typeof marked !== 'undefined') {
                editor.innerHTML = sanitizeRendered(parseMarkdownToHtml(ta.value));
                convertUrlsToEmbeds(editor);
            } else {
                editor.textContent = ta.value;
            }
        }

        if (form) {
            form.setAttribute('novalidate', '');
            ta.removeAttribute('required');
            form.addEventListener('submit', function(e) {
                try {
                    // If the user is currently in markdown view, convert their
                    // markdown textarea into the rich-text editor first so no
                    // edits are lost on submit.
                    var mdDisplay = wrap.querySelector('.editbored-markdown-display');
                    if (isMarkdownVisible(mdDisplay)) {
                        editor.innerHTML = sanitizeRendered(parseMarkdownToHtml(mdDisplay.value));
                        convertUrlsToEmbeds(editor);
                    }
                    // Remove the (editor-only) embed remove buttons so the "✕"
                    // never ends up in the submitted Markdown/output.
                    editor.querySelectorAll('.link-preview-wrap > button').forEach(function(b) { b.remove(); });
                    // Remove zero-width spacers used to place the caret after embeds.
                    editor.querySelectorAll('.editbored-caret-spacer').forEach(function(s) { s.remove(); });
                    // Remove editor-only marker from manual links so the saved
                    // Markdown carries a plain [text](url) with no preview on re-render.
                    editor.querySelectorAll('[data-editbored-link]').forEach(function(a) { a.removeAttribute('data-editbored-link'); });
                    // Replace each embed wrapper with its bare URL (on its own
                    // line) so the server can build the proper embed/card.
                    flattenEmbedsToUrls(editor);
                    ta.value = htmlToMarkdown(editor.innerHTML);
                } catch(err) {
                    console.error('editbored submit failed:', err);
                    ta.value = editor.textContent || editor.innerText || '';
                }
                if (!ta.value || !ta.value.trim()) {
                    e.preventDefault();
                    editor.focus();
                    editor.style.border = '1px solid #ff3b30';
                    setTimeout(function() { editor.style.border = ''; }, 2000);
                }
            });
        }

        toolbar.addEventListener('mousedown', function(e) {
            if (e.target.closest('button')) e.preventDefault();
        });
        toolbar.addEventListener('click', function(e) {
            var btn = e.target.closest('[data-cmd]');
            if (!btn) return;
            var cmd = btn.getAttribute('data-cmd');
            handleCommand(editor, markdownDisplay, cmd, ta);
        });
        sheet.addEventListener('mousedown', function(e) {
            if (e.target.closest('[data-cmd]')) e.preventDefault();
        });
        sheet.addEventListener('click', function(e) {
            if (e.target.closest('.editbored-mobile-sheet-backdrop') || e.target.closest('.editbored-mobile-sheet-close')) {
                closeMobileSheet(wrap);
                return;
            }
            var item = e.target.closest('[data-cmd]');
            if (!item) return;
            var cmd = item.getAttribute('data-cmd');
            closeMobileSheet(wrap);
            handleCommand(editor, markdownDisplay, cmd, ta);
        });
        moreBtn.addEventListener('click', function() {
            openMobileSheet(wrap);
        });

        mobileClose.addEventListener('click', function() {
            closeMobileComposer(wrap);
        });
        mobileSubmit.addEventListener('click', function() {
            var f = ta.closest('form') || form;
            if (!f) return;
            var submitBtn = getComposerSubmitButton(f);
            if (submitBtn) {
                submitBtn.click();
            } else if (typeof f.requestSubmit === 'function') {
                f.requestSubmit();
            } else {
                f.submit();
            }
        });
        wrap.addEventListener('focusin', function(e) {
            if (!isMobileView()) return;
            if (e.target === editor || e.target === markdownDisplay || (editor.contains && editor.contains(e.target))) {
                openMobileComposer(wrap);
            }
        });
        wrap.addEventListener('keydown', function(e) {
            if (e.target === markdownDisplay) {
                var mdShortcut = shortcutCommand(e);
                if (mdShortcut === 'markdown') {
                    e.preventDefault();
                    toggleMarkdownView(editor, markdownDisplay);
                    return;
                }
            }
            if (e.key !== 'Escape') return;
            var openSheet = wrap.querySelector('.editbored-mobile-sheet.open');
            if (openSheet) {
                e.preventDefault();
                e.stopPropagation();
                closeMobileSheet(wrap);
                return;
            }
            if (activeMobileWrap === wrap && (!mentionDropdown || mentionDropdown.style.display === 'none')) {
                e.preventDefault();
                closeMobileComposer(wrap);
            }
        });

        editor.addEventListener('input', function() { updateToolbarState(toolbar); });
        editor.addEventListener('keyup', function() { updateToolbarState(toolbar); });
        editor.addEventListener('mouseup', function() { updateToolbarState(toolbar); });
        editor.addEventListener('click', function() { updateToolbarState(toolbar); });

        editor.addEventListener('input', function() { handleMention(editor, ta); });
        var ebEmbedTimer = null;
        editor.addEventListener('input', function() {
            if (ebEmbedTimer) clearTimeout(ebEmbedTimer);
            ebEmbedTimer = setTimeout(function() { convertUrlsToEmbeds(editor); }, 600);
        });
        editor.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && mentionDropdown) {
                if (mentionDropdown.style.display !== 'none') e.stopPropagation();
                closeMentionDropdown();
            }
            if (e.key === 'Enter' && mentionDropdown && mentionDropdown.style.display !== 'none') {
                e.preventDefault();
                var active = mentionDropdown.querySelector('.active');
                if (active) selectMention(active, editor, ta);
            }
            if (e.key === 'ArrowDown' && mentionDropdown && mentionDropdown.style.display !== 'none') {
                e.preventDefault();
                var items = mentionDropdown.querySelectorAll('.editbored-mention-item');
                var active = mentionDropdown.querySelector('.active');
                var idx = Array.from(items).indexOf(active);
                if (active) active.classList.remove('active');
                items[(idx + 1) % items.length].classList.add('active');
            }
            if (e.key === 'ArrowUp' && mentionDropdown && mentionDropdown.style.display !== 'none') {
                e.preventDefault();
                var items = mentionDropdown.querySelectorAll('.editbored-mention-item');
                var active = mentionDropdown.querySelector('.active');
                var idx = Array.from(items).indexOf(active);
                if (active) active.classList.remove('active');
                items[(idx - 1 + items.length) % items.length].classList.add('active');
            }
        });

        editor.addEventListener('paste', function(e) {
            e.preventDefault();
            var text = e.clipboardData.getData('text/plain');
            document.execCommand('insertText', false, text);
            setTimeout(function() { convertUrlsToEmbeds(editor); }, 50);
        });

        editor.addEventListener('keydown', function(e) {
            var shortcut = shortcutCommand(e);
            if (shortcut) {
                e.preventDefault();
                handleCommand(editor, markdownDisplay, shortcut, ta);
                return;
            }
            // Exit code block or blockquote on Enter at end of block
            if (e.key === "Enter" && !e.shiftKey) {
                var sel = window.getSelection();
                if (sel.rangeCount > 0) {
                    var node = sel.anchorNode;
                    var pre = node.parentElement.closest("pre"); var codeEl = node.parentElement.closest("code");
                    var bq = node.parentElement.closest("blockquote");
                    if (pre || bq || codeEl) {
                        var block = pre || bq || codeEl;
                        var range = sel.getRangeAt(0);
                        var blockRange = document.createRange();
                        blockRange.selectNodeContents(block);
                        blockRange.setStart(range.endContainer, range.endOffset);
                        var isAtEnd = blockRange.toString().trim() === "";
                        if (isAtEnd) {
                            e.preventDefault();
                            var p = document.createElement("p");
                            p.innerHTML = "<br>";
                            block.parentNode.insertBefore(p, block.nextSibling);
                            var newRange = document.createRange();
                            newRange.setStart(p, 0);
                            newRange.collapse(true);
                            sel.removeAllRanges();
                            sel.addRange(newRange);
                        }
                    }
                }
            }
        });

        editor.addEventListener('blur', function() {
            setTimeout(function() { convertUrlsToEmbeds(editor); }, 100);
        });

        if (!isMobileView()) {
            editor.focus();
            if (wrap.scrollIntoView && !wrap.closest('.reply-box') && !wrap.closest('details.post-reply')) {
                wrap.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
        }

        if (!mentionDropdown) {
            mentionDropdown = document.createElement('div');
            mentionDropdown.className = 'editbored-mentions-dropdown';
            document.body.appendChild(mentionDropdown);
        }
    }

    function handleCommand(editor, markdownDisplay, cmd, ta) {
        editor.focus();
        switch (cmd) {
            case 'bold': document.execCommand('bold', false, null); break;
            case 'italic': document.execCommand('italic', false, null); break;
            case 'strikethrough': document.execCommand('strikeThrough', false, null); break;
            case 'ul': document.execCommand('insertUnorderedList', false, null); break;
            case 'ol': document.execCommand('insertOrderedList', false, null); break;
            case 'link': insertLink(editor); break;
            case 'image': triggerImageUpload(editor, ta); break;
            case 'code': toggleInlineCode(editor); break;
            case 'codeblock': toggleCodeBlock(editor); break;
            case 'quote': toggleQuote(editor); break;
            case 'mention': document.execCommand('insertText', false, '@'); handleMention(editor, ta); break;
            case 'markdown': toggleMarkdownView(editor, markdownDisplay); break;
        }
        updateToolbarState(editor.closest('.editbored-wrap').querySelector('.editbored-toolbar'));
    }

    function toggleInlineCode(editor) {
        var selection = window.getSelection();
        if (selection.rangeCount > 0) {
            var range = selection.getRangeAt(0);
            var parent = range.startContainer.parentElement;
            if (parent && parent.closest && parent.closest('code')) {
                var code = parent.closest('code');
                var text = document.createTextNode(code.textContent);
                code.parentNode.replaceChild(text, code);
            } else {
                var text = selection.toString() || 'code';
                document.execCommand('insertHTML', false, '<code>' + escapeHtml(text) + '</code>');
            }
        }
    }

    function toggleCodeBlock(editor) {
        var selection = window.getSelection();
        if (selection.rangeCount > 0) {
            var range = selection.getRangeAt(0);
            var pre = range.startContainer.parentElement.closest('pre');
            if (pre) {
                var text = document.createTextNode(pre.textContent);
                pre.parentNode.replaceChild(text, pre);
            } else {
                var text = selection.toString() || 'code';
                document.execCommand('insertHTML', false, '<pre><code>' + escapeHtml(text) + '</code></pre>');
            }
        }
    }

    function toggleQuote(editor) {
        var selection = window.getSelection();
        if (selection.rangeCount > 0) {
            var range = selection.getRangeAt(0);
            var blockquote = range.startContainer.parentElement.closest('blockquote');
            if (blockquote) {
                var p = document.createElement('p');
                p.innerHTML = blockquote.innerHTML;
                blockquote.parentNode.replaceChild(p, blockquote);
            } else {
                var text = selection.toString() || 'Quote';
                document.execCommand('insertHTML', false, '<blockquote><p>' + escapeHtml(text) + '</p></blockquote>');
            }
        }
    }

    // Parse markdown to HTML, falling back to a line-break escaping when the
    // marked library is not yet available (e.g. it loads after init()). This
    // prevents typed markdown from being silently lost on toggle.
    function parseMarkdownToHtml(src) {
        if (typeof marked !== 'undefined') {
            try {
                return marked.parse(src);
            } catch (e) {
                console.error('editbored: marked.parse failed', e);
            }
        }
        return escapeHtml(src).replace(/\n/g, '<br>');
    }

    function toggleMarkdownView(editor, markdownDisplay) {
        var wrap = editor.closest('.editbored-wrap');
        var toolbar = wrap.querySelector('.editbored-toolbar');
        var backBtn = wrap.querySelector('.editbored-back-to-rich');
        var isMarkdownMode = isMarkdownVisible(markdownDisplay);

        if (isMarkdownMode) {
            markdownDisplay.style.display = 'none';
            editor.style.removeProperty('display');
            toolbar.style.removeProperty('display');
            if (backBtn) backBtn.style.display = 'none';
            if (markdownDisplay.value) {
                editor.innerHTML = sanitizeRendered(parseMarkdownToHtml(markdownDisplay.value));
                convertUrlsToEmbeds(editor);
            }
            editor.focus();
        } else {
            flattenEmbedsToUrls(editor);
            markdownDisplay.value = htmlToMarkdown(editor.innerHTML);
            editor.style.display = 'none';
            markdownDisplay.style.display = 'block';
            markdownDisplay.readOnly = false;
            toolbar.style.display = 'none';
            if (backBtn) backBtn.style.display = 'block';
            markdownDisplay.focus();
        }
    }

    function insertLink(editor) {
        var url = prompt(I18N.enter_url);
        if (url) {
            var selection = window.getSelection();
            var text = selection.toString() || url;
            var a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.textContent = text;
            a.setAttribute('data-editbored-link', '1');
            var sel = window.getSelection();
            var range = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
            if (range && editor.contains(range.commonAncestorContainer)) {
                range.deleteContents();
                range.insertNode(a);
            } else {
                editor.appendChild(a);
            }
            var tail = document.createTextNode('\u00A0');
            a.parentNode.insertBefore(tail, a.nextSibling);
            var newRange = document.createRange();
            newRange.setStart(tail, 1);
            newRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(newRange);
            editor.focus();
        }
    }

    function triggerImageUpload(editor, ta) {
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = function() {
            if (!input.files.length) return;
            var wrap = editor.closest('.editbored-wrap');
            uploadImage(input.files[0], editor, ta, wrap.querySelector('.editbored-progress-bar'), wrap.querySelector('.editbored-progress'));
        };
        input.click();
    }

    function uploadImage(file, editor, ta, progressBar, progress) {
        if (!UPLOAD_URL) { alert(I18N.upload_not_configured); return; }
        var formData = new FormData();
        formData.append('editbored_image', file);
        formData.append('csrf_token', CSRF);
        progress.style.display = 'block';
        progressBar.style.width = '50%';
        var xhr = new XMLHttpRequest();
        xhr.open('POST', UPLOAD_URL, true);
        xhr.onload = function() {
            progress.style.display = 'none';
            if (xhr.status >= 200 && xhr.status < 300) {
                try {
                    var data = JSON.parse(xhr.responseText);
                    if (data.url) {
                        editor.focus();
                        var img = document.createElement('img');
                        img.src = data.url;
                        img.alt = file.name;
                        img.className = 'link-preview-image-img';
                        var sel = window.getSelection();
                        if (sel.rangeCount) {
                            var range = sel.getRangeAt(0);
                            range.deleteContents();
                            range.insertNode(img);
                        } else {
                            editor.appendChild(img);
                        }
                    } else if (data.error) { alert(data.error); }
                } catch (e) { alert(I18N.upload_failed); }
            } else { alert(I18N.upload_failed + ': ' + xhr.status); }
        };
        xhr.onerror = function() { progress.style.display = 'none'; alert(I18N.network_error); };
        xhr.send(formData);
    }

    function handleMention(editor, ta) {
        var selection = window.getSelection();
        if (!selection.rangeCount) { closeMentionDropdown(); return; }
        var range = selection.getRangeAt(0);
        var node = selection.anchorNode;
        if (!node) { closeMentionDropdown(); return; }
        var text = node.textContent || '';
        var offset = selection.anchorOffset;
        var textBefore = text.substring(0, offset);
        var atIdx = textBefore.lastIndexOf('@');
        if (atIdx === -1 || (atIdx > 0 && textBefore.charAt(atIdx - 1).match(/\w/))) { closeMentionDropdown(); return; }
        var query = textBefore.substring(atIdx + 1);
        if (query === '' || query.indexOf(' ') === -1) {
            var filtered = USERS.filter(function(u) { return u.username.toLowerCase().startsWith(query.toLowerCase()); });
            if (filtered.length > 0) {
                mentionDropdown.innerHTML = '';
                filtered.forEach(function(u, i) {
                    var item = document.createElement('div');
                    item.className = 'editbored-mention-item' + (i === 0 ? ' active' : '');
                    item.textContent = '@' + u.username;
                    item.addEventListener('mousedown', function(e) { e.preventDefault(); selectMention(item, editor, ta); });
                    mentionDropdown.appendChild(item);
                });
                var rect = range.getBoundingClientRect();
                mentionDropdown.style.display = 'block';
                mentionDropdown.style.position = 'fixed';
                var vw = window.innerWidth || document.documentElement.clientWidth;
                var vh = window.innerHeight || document.documentElement.clientHeight;
                var ddw = mentionDropdown.offsetWidth;
                var ddh = mentionDropdown.offsetHeight;
                var left = Math.min(Math.max(8, rect.left), Math.max(8, vw - ddw - 8));
                var top = rect.bottom + 4;
                if (top + ddh > vh - 8 && rect.top - ddh - 4 >= 8) {
                    top = rect.top - ddh - 4;
                }
                top = Math.max(8, Math.min(top, Math.max(8, vh - ddh - 8)));
                mentionDropdown.style.left = left + 'px';
                mentionDropdown.style.top = top + 'px';
                mentionDropdown.style.maxWidth = Math.max(120, vw - 16) + 'px';
                activeMentionEditor = editor;
            } else { closeMentionDropdown(); }
        } else { closeMentionDropdown(); }
    }

    function selectMention(item, editor, ta) {
        var username = item.textContent.replace('@', '');
        var selection = window.getSelection();
        if (selection.rangeCount) {
            var range = selection.getRangeAt(0);
            var node = selection.anchorNode;
            var text = node.textContent || '';
            var offset = selection.anchorOffset;
            var textBefore = text.substring(0, offset);
            var atIdx = textBefore.lastIndexOf('@');
            if (atIdx !== -1) {
                var newRange = document.createRange();
                newRange.setStart(node, atIdx);
                newRange.setEnd(node, offset);
                newRange.deleteContents();
                var span = document.createElement('span');
                span.className = 'mention';
                span.contentEditable = 'false';
                span.textContent = '@' + username;
                newRange.insertNode(span);
                var space = document.createTextNode('\u00A0');
                span.parentNode.insertBefore(space, span.nextSibling);
                var newRange2 = document.createRange();
                newRange2.setStart(space, 1);
                newRange2.collapse(true);
                selection.removeAllRanges();
                selection.addRange(newRange2);
            }
        }
        closeMentionDropdown();
    }

    function closeMentionDropdown() {
        if (mentionDropdown) { mentionDropdown.style.display = 'none'; mentionDropdown.innerHTML = ''; }
        activeMentionEditor = null;
    }

    // ===== LINK PREVIEW SYSTEM =====

    function detectPreviewType(url) {
        if (/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)/.test(url)) return 'youtube';
        if (/(?:twitter|x)\.com\/[a-zA-Z0-9_]+\/status\/(\d+)/.test(url)) return 'twitter';
        if (/instagram\.com\/(?:[a-zA-Z0-9_.]+\/)?p\/[a-zA-Z0-9_-]+\/?/.test(url)) return 'instagram';
        if (/facebook\.com\/(?:watch\/\?v=|reel\/|(?:[a-zA-Z0-9.]+\/)?(?:videos|posts)\/)/.test(url)) return 'facebook';
        if (/\.(jpg|jpeg|png|gif|webp|svg)(\?.*)?$/i.test(url)) return 'image';
        if (/^https?:\/\/[^\s]+$/.test(url)) return 'generic';
        return null;
    }

    function createEmbedHTML(url, type) {
        // Escape the URL for safe insertion into HTML attributes (defence
        // against quote-breaking / attribute injection from a crafted URL).
        var eu = escapeHtml(url);
        if (type === 'youtube') {
            var match = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
            var id = match ? match[1] : '';
            if (!id) return null;
            return '<div class="link-preview link-preview--youtube">' +
                '<iframe src="https://www.youtube.com/embed/' + id + '" allowfullscreen></iframe></div>';
        }
        if (type === 'twitter') {
            return '<div class="link-preview link-preview--twitter">' +
                '<blockquote class="twitter-tweet" data-dnt="true"><a href="' + eu + '"></a></blockquote></div>';
        }
        if (type === 'instagram') {
            return '<div class="link-preview link-preview--instagram">' +
                '<blockquote class="instagram-media" data-instgrm-captioned data-instgrm-permalink="' + eu + '" data-instgrm-version="15">' +
                '<div class="instagram-placeholder"><div class="instagram-placeholder-inner">' +
                '<a href="' + eu + '" class="instagram-placeholder-link" target="_blank">' +
                '<div class="instagram-placeholder-header">' +
                '<div class="instagram-placeholder-avatar"></div>' +
                '<div class="instagram-placeholder-name">' +
                '<div class="instagram-placeholder-name-line"></div>' +
                '<div class="instagram-placeholder-name-line-short"></div>' +
                '</div></div>' +
                '<div class="instagram-placeholder-spacer"></div>' +
                '<div class="instagram-placeholder-icon">' +
                '<svg width="50px" height="50px" viewBox="0 0 60 60" version="1.1" xmlns="https://www.w3.org/2000/svg"><g stroke="none" stroke-width="1" fill="none" fill-rule="evenodd"><g transform="translate(-511.000000, -20.000000)" fill="#000000"><g><path d="M556.869,30.41 C554.814,30.41 553.148,32.076 553.148,34.131 C553.148,36.186 554.814,37.852 556.869,37.852 C558.924,37.852 560.59,36.186 560.59,34.131 C560.59,32.076 558.924,30.41 556.869,30.41 M541,60.657 C535.114,60.657 530.342,55.887 530.342,50 C530.342,44.114 535.114,39.342 541,39.342 C546.887,39.342 551.658,44.114 551.658,50 C551.658,55.887 546.887,60.657 541,60.657 M541,33.886 C532.1,33.886 524.886,41.1 524.886,50 C524.886,58.899 532.1,66.113 541,66.113 C549.9,66.113 557.115,58.899 557.115,50 C557.115,41.1 549.9,33.886 541,33.886 M565.378,62.101 C565.244,65.022 564.756,66.606 564.346,67.663 C563.803,69.06 563.154,70.057 562.106,71.106 C561.058,72.155 560.06,72.803 558.662,73.347 C557.607,73.757 556.021,74.244 553.102,74.378 C549.944,74.521 548.997,74.552 541,74.552 C533.003,74.552 532.056,74.521 528.898,74.378 C525.979,74.244 524.393,73.757 523.338,73.347 C521.94,72.803 520.942,72.155 519.894,71.106 C518.846,70.057 518.197,69.06 517.654,67.663 C517.244,66.606 516.755,65.022 516.623,62.101 C516.479,58.943 516.448,57.996 516.448,50 C516.448,42.003 516.479,41.056 516.623,37.899 C516.755,34.978 517.244,33.391 517.654,32.338 C518.197,30.938 518.846,29.942 519.894,28.894 C520.942,27.846 521.94,27.196 523.338,26.654 C524.393,26.244 525.979,25.756 528.898,25.623 C532.057,25.479 533.004,25.448 541,25.448 C548.997,25.448 549.943,25.479 553.102,25.623 C556.021,25.756 557.607,26.244 558.662,26.654 C560.06,27.196 561.058,27.846 562.106,28.894 C563.154,29.942 563.803,30.938 564.346,32.338 C564.756,33.391 565.244,34.978 565.378,37.899 C565.522,41.056 565.552,42.003 565.552,50 C565.552,57.996 565.522,58.943 565.378,62.101"></path></g></g></g></svg></div>' +
                '<div class="instagram-placeholder-cta"><div class="instagram-placeholder-cta-text">Visualizza questo post su Instagram</div></div>' +
                '<div class="instagram-placeholder-bottom-spacer"></div></a></div></blockquote></div>';
        }
        if (type === 'facebook') {
            return '<div class="link-preview link-preview--facebook">' +
                '<iframe src="https://www.facebook.com/plugins/post.php?href=' + encodeURIComponent(url) + '&show_text=true&width=500"></iframe></div>';
        }
        if (type === 'image') {
            return '<div class="link-preview link-preview--image">' +
                '<img src="' + eu + '" alt="Image" class="link-preview-image-img"></div>';
        }
        if (type === 'generic') {
            var domain = '';
            try { domain = new URL(url).hostname; } catch(e) { domain = url.replace(/^https?:\/\//, '').split('/')[0]; }
            var favicon = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(domain) + '&sz=32';
            return '<div class="link-preview link-preview--generic">' +
                '<a href="' + eu + '" target="_blank" class="link-preview-card-link">' +
                '<img src="' + favicon + '" alt="" class="link-preview-card-favicon" onerror="this.style.display=\'none\'">' +
                '<div class="link-preview-card-content">' +
                '<div class="link-preview-card-title">' + escapeHtml(domain) + '</div>' +
                '<div class="link-preview-card-subtitle">' + escapeHtml(domain) + '</div>' +
                '</div></a></div>';
        }
        return null;
    }

    function buildEmbedWrapper(url, type, withRemoveBtn, editor) {
        var embedHtml = createEmbedHTML(url, type);
        if (!embedHtml) return null;

        var wrapper = document.createElement('div');
        wrapper.className = 'link-preview-wrap';
        wrapper.setAttribute('data-url', url);
        if (withRemoveBtn) wrapper.contentEditable = 'false';
        wrapper.innerHTML = embedHtml;

        if (withRemoveBtn) {
            var removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'link-preview-remove-btn';
            removeBtn.innerHTML = '✕';
            removeBtn.title = I18N.remove_preview;
            removeBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                var next = wrapper.nextSibling;
                wrapper.remove();
                if (next) {
                    next.focus();
                    var r = document.createRange();
                    r.setStart(next, 0);
                    r.collapse(true);
                    var s = window.getSelection();
                    s.removeAllRanges();
                    s.addRange(r);
                } else if (editor) {
                    editor.focus();
                }
            });
            wrapper.appendChild(removeBtn);
        }

        return wrapper;
    }

    // Convert every bare URL in the editor into an embed preview. We collect
    // all URLs in a text node FIRST, then rebuild that node in a single pass
    // (back-to-front). Mutating the node while scanning would split it via
    // insertNode() and hide the remaining URLs — which is why only the first
    // embed ever appeared.
    function convertUrlsToEmbeds(editor) {
        var walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null, false);
        var textNodes = [];
        var node;
        while (node = walker.nextNode()) {
            textNodes.push(node);
        }
        var urlRegex = /(https?:\/\/[^\s<>"']+)/g;
        textNodes.forEach(function(textNode) {
            var parent = textNode.parentElement;
            if (parent && parent.closest && (parent.closest('a') || parent.closest('[data-editbored-link]') || parent.closest('.link-preview-wrap'))) {
                return;
            }
            var matches = [];
            var m;
            urlRegex.lastIndex = 0;
            while ((m = urlRegex.exec(textNode.textContent)) !== null) {
                var url = m[0];
                if (detectPreviewType(url)) {
                    matches.push({ url: url, index: m.index, len: url.length });
                }
            }
            if (!matches.length) return;

            var frag = document.createDocumentFragment();
            var cursor = textNode.textContent.length;
            var lastEmbed = null;
            for (var k = matches.length - 1; k >= 0; k--) {
                var mm = matches[k];
                if (cursor > mm.index + mm.len) {
                    frag.insertBefore(
                        document.createTextNode(textNode.textContent.slice(mm.index + mm.len, cursor)),
                        frag.firstChild
                    );
                }
                var url = mm.url;
                var type = detectPreviewType(url);
                if (type === 'image') {
                    var img = document.createElement('img');
                    img.src = url;
                    img.alt = '';
                    img.className = 'link-preview-image-img';
                    frag.insertBefore(img, frag.firstChild);
                    lastEmbed = img;
                } else {
                    var embedHtml = createEmbedHTML(url, type);
                    if (embedHtml) {
                        var wrapper = buildEmbedWrapper(url, type, true, editor);
                        if (wrapper) {
                            frag.insertBefore(document.createElement('br'), frag.firstChild);
                            frag.insertBefore(wrapper, frag.firstChild);
                            lastEmbed = wrapper;
                            processSocialEmbeds(wrapper, type);
                        } else {
                            frag.insertBefore(document.createTextNode(url), frag.firstChild);
                        }
                    } else {
                        frag.insertBefore(document.createTextNode(url), frag.firstChild);
                    }
                }
                frag.insertBefore(document.createElement('br'), frag.firstChild);
                cursor = mm.index;
            }
            if (cursor > 0) {
                frag.insertBefore(
                    document.createTextNode(textNode.textContent.slice(0, cursor)),
                    frag.firstChild
                );
            }
            textNode.parentNode.replaceChild(frag, textNode);
            // Place the caret right after the last embed so typing continues
            // below the preview instead of above it.
            if (lastEmbed && lastEmbed.parentNode) {
                var after = document.createTextNode('\u00A0');
                if (lastEmbed.nextSibling) {
                    lastEmbed.parentNode.insertBefore(after, lastEmbed.nextSibling);
                } else {
                    lastEmbed.parentNode.appendChild(after);
                }
                var range = document.createRange();
                range.setStart(after, 1);
                range.collapse(true);
                var sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
            }
        });
    }

    function processSocialEmbeds(wrapper, type) {
        if (type === 'instagram') {
            var tryInstagram = function(attempts) {
                if (attempts > 10) return;
                if (window.instgrm && window.instgrm.Embeds) {
                    window.instgrm.Embeds.process();
                } else {
                    setTimeout(function() { tryInstagram(attempts + 1); }, 300);
                }
            };
            setTimeout(function() { tryInstagram(0); }, 500);
        }
        if (type === 'facebook') {
            setTimeout(function() {
                if (typeof FB !== 'undefined') {
                    FB.XFBML.parse(wrapper);
                }
            }, 500);
        }
        if (type === 'twitter') {
            setTimeout(function() {
                if (typeof twttr !== 'undefined' && twttr.widgets) {
                    twttr.widgets.load(wrapper);
                }
            }, 500);
        }
    }

    function updateToolbarState(toolbar) {
        if (!toolbar) return;
        var wrap = toolbar.closest ? toolbar.closest('.editbored-wrap') : null;
        toolbar.querySelectorAll('[data-cmd]').forEach(function(b) { b.classList.remove('active'); });
        if (wrap) wrap.querySelectorAll('.editbored-sheet-item').forEach(function(b) { b.classList.remove('active'); });
        var editor = wrap ? wrap.querySelector('.editbored-editor') : null;
        var markdownDisplay = wrap ? wrap.querySelector('.editbored-markdown-display') : null;
        if (!editor) return;
        var states = {};
        var sel = window.getSelection();
        var inEditor = !!(sel && sel.rangeCount > 0 && sel.anchorNode &&
            (sel.anchorNode === editor || editor.contains(sel.anchorNode)));
        if (inEditor) {
            try {
                if (document.queryCommandState('bold')) states.bold = true;
                if (document.queryCommandState('italic')) states.italic = true;
                if (document.queryCommandState('strikeThrough')) states.strikethrough = true;
                if (document.queryCommandState('insertUnorderedList')) states.ul = true;
                if (document.queryCommandState('insertOrderedList')) states.ol = true;
            } catch (e) {}
            var node = sel.anchorNode;
            var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
            var closestInEditor = function(selector) {
                var found = el && el.closest ? el.closest(selector) : null;
                return (found && editor.contains(found)) ? found : null;
            };
            if (closestInEditor('a')) states.link = true;
            if (closestInEditor('blockquote')) states.quote = true;
            if (closestInEditor('pre')) {
                states.codeblock = true;
            } else if (closestInEditor('code')) {
                states.code = true;
            }
            var listEl = closestInEditor('ul, ol');
            if (listEl) {
                if (listEl.tagName.toLowerCase() === 'ol') states.ol = true;
                else states.ul = true;
            }
        }
        if (isMarkdownVisible(markdownDisplay)) {
            states.markdown = true;
        }
        Object.keys(states).forEach(function(cmd) {
            if (!states[cmd]) return;
            toolbar.querySelectorAll('[data-cmd="' + cmd + '"]').forEach(function(btn) {
                btn.classList.add('active');
            });
            if (wrap) wrap.querySelectorAll('.editbored-sheet-item[data-cmd="' + cmd + '"]').forEach(function(btn) {
                btn.classList.add('active');
            });
        });
    }

    document.addEventListener('selectionchange', function() {
        document.querySelectorAll('.editbored-toolbar').forEach(function(toolbar) {
            updateToolbarState(toolbar);
        });
    });

    /**
     * Replace every .link-preview-wrap embed in a DOM subtree with a plain text
     * node holding its bare URL (on its own line). This is done in the DOM so we
     * don't have to parse nested <div>s with fragile regexes, and it guarantees
     * each embed becomes exactly one URL for the Markdown conversion.
     */
    function flattenEmbedsToUrls(root) {
        root.querySelectorAll('.link-preview-wrap').forEach(function(w) {
            var url = w.getAttribute('data-url') || '';
            var txt = document.createTextNode(url ? '\n' + url + '\n\n' : '');
            if (w.parentNode) {
                w.parentNode.insertBefore(txt, w);
                w.parentNode.removeChild(w);
            }
        });
    }

    function htmlToMarkdown(html) {
        var text = html;

        // Blockquote (process before inline tags).
        text = text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, function(m, c) {
            c = c.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?p[^>]*>/gi, '\n');
            c = c.replace(/^\s+|\s+$/g, '');
            return '\n> ' + c.replace(/\n/g, '\n> ') + '\n\n';
        });

        // Fenced code block (pre > code, or bare pre).
        text = text.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, function(m, c) {
            c = c.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '$1');
            c = c.replace(/<br\s*\/?>/gi, '\n');
            c = stripTags(c);
            return '\n```\n' + c.replace(/^\n+|\n+$/g, '') + '\n```\n\n';
        });

        // Ordered & unordered lists. Each <li> becomes a line; the wrapping
        // <ol>/<ul> (and any start=) is stripped afterwards.
        text = text.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, function(m, c) {
            var idx = 1;
            return '\n' + c.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, function(lm, lc) {
                return (idx++) + '. ' + stripTags(lc).replace(/\s+/g, ' ').trim() + '\n';
            }) + '\n';
        });
        text = text.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, function(m, c) {
            return '\n' + c.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, function(lm, lc) {
                return '- ' + stripTags(lc).replace(/\s+/g, ' ').trim() + '\n';
            }) + '\n';
        });
        // Standalone <li> (no wrapper) – treat as bullets.
        text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- ' + stripTags('$1').replace(/\s+/g, ' ').trim() + '\n');

        // Headings.
        text = text.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n\n');
        text = text.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n\n');
        text = text.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n\n');
        text = text.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n\n');

        // Inline code.
        text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');

        // Links & images.
        text = text.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
        text = text.replace(/<img[^>]*src="([^"]*)"[^>]*>/gi, '![image]($1)');

        // Emphasis.
        text = text.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**');
        text = text.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**');
        text = text.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*');
        text = text.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*');
        text = text.replace(/<del[^>]*>([\s\S]*?)<\/del>/gi, '~~$1~~');
        text = text.replace(/<s[^>]*>([\s\S]*?)<\/s>/gi, '~~$1~~');
        text = text.replace(/<strike[^>]*>([\s\S]*?)<\/strike>/gi, '~~$1~~');

        text = text.replace(/<hr[^>]*>/gi, '\n---\n\n');
        text = text.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n\n');
        text = text.replace(/<br\s*\/?>/gi, '\n');
        text = text.replace(/<span[^>]*class="mention"[^>]*>([\s\S]*?)<\/span>/gi, '$1');

        text = stripTags(text);
        text = text.replace(/[ \t]+\n/g, '\n');
        text = text.replace(/\n{4,}/g, '\n\n\n');
        return text.trim();
    }

    function stripTags(html) {
        var div = document.createElement('div');
        div.innerHTML = html;
        return div.textContent || div.innerText || '';
    }

    function escapeHtml(text) {
        var div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Expand embeds inside already-rendered post content (the server has
    // already produced the sanitized HTML; we only add the live social
    // iframes/cards for URLs that remain as plain text). Every URL in a text
    // node is processed, not just the first.
    function processContentEmbeds() {
        var containers = document.querySelectorAll('.thread-content, .post-content, .markdown-content');
        containers.forEach(function(container) {
            var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
            var textNodes = [];
            var node;
            while (node = walker.nextNode()) {
                if (node.parentElement.closest('a') || node.parentElement.closest('.link-preview-wrap')) continue;
                textNodes.push(node);
            }
            var urlRegex = /(https?:\/\/[^\s<>"']+)/g;
            textNodes.forEach(function(textNode) {
                var matches = [];
                var m;
                urlRegex.lastIndex = 0;
                while ((m = urlRegex.exec(textNode.textContent)) !== null) {
                    var url = m[0];
                    if (detectPreviewType(url)) {
                        matches.push({ url: url, index: m.index, len: url.length });
                    }
                }
                if (!matches.length) return;
                var frag = document.createDocumentFragment();
                var cursor = textNode.textContent.length;
                for (var k = matches.length - 1; k >= 0; k--) {
                    var mm = matches[k];
                    if (cursor > mm.index + mm.len) {
                        frag.insertBefore(
                            document.createTextNode(textNode.textContent.slice(mm.index + mm.len, cursor)),
                            frag.firstChild
                        );
                    }
                    var url = mm.url;
                    var type = detectPreviewType(url);
                    var embedHtml = createEmbedHTML(url, type);
                    if (embedHtml) {
                        var wrapper = buildEmbedWrapper(url, type, true, editor);
                        if (wrapper) {
                            frag.insertBefore(document.createElement('br'), frag.firstChild);
                            frag.insertBefore(wrapper, frag.firstChild);
                            processSocialEmbeds(wrapper, type);
                        } else {
                            frag.insertBefore(document.createTextNode(url), frag.firstChild);
                        }
                    } else {
                        frag.insertBefore(document.createTextNode(url), frag.firstChild);
                    }
                    frag.insertBefore(document.createElement('br'), frag.firstChild);
                    cursor = mm.index;
                }
                if (cursor > 0) {
                    frag.insertBefore(
                        document.createTextNode(textNode.textContent.slice(0, cursor)),
                        frag.firstChild
                    );
                }
                textNode.parentNode.replaceChild(frag, textNode);
            });
        });
    }

    // Process embeds already rendered by server (blockquote.twitter-tweet, div.fb-post,
    // blockquote.instagram-media) and activate them via platform SDKs.
    function processServerEmbeds() {
        var containers = document.querySelectorAll('.thread-content, .post-content, .markdown-content');
        containers.forEach(function(container) {
            // Process Twitter embeds
            container.querySelectorAll('.twitter-tweet').forEach(function(tweet) {
                if (tweet.dataset.editboredProcessed) return;
                tweet.dataset.editboredProcessed = '1';
                var wrapper = tweet.closest('.embed-twitter');
                if (wrapper) {
                    processSocialEmbeds(wrapper, 'twitter');
                }
            });
            // Process Facebook embeds
            container.querySelectorAll('.fb-post').forEach(function(post) {
                if (post.dataset.editboredProcessed) return;
                post.dataset.editboredProcessed = '1';
                var wrapper = post.closest('.embed-facebook');
                if (wrapper) {
                    processSocialEmbeds(wrapper, 'facebook');
                }
            });
            // Process Instagram embeds
            container.querySelectorAll('.instagram-media').forEach(function(ig) {
                if (ig.dataset.editboredProcessed) return;
                ig.dataset.editboredProcessed = '1';
                var wrapper = ig.closest('.embed-instagram');
                if (wrapper) {
                    processSocialEmbeds(wrapper, 'instagram');
                }
            });
        });
    }
    function renderMarkdownContent() {
        setTimeout(processServerEmbeds, 100);
        setTimeout(processContentEmbeds, 150);
    }

    function init() {
        var tas = findTextareas();
        console.log('editbored init: found', tas.length, 'textarea(s)');
        tas.forEach(wrapTextarea);
        renderMarkdownContent();
        setTimeout(processServerEmbeds, 200);
        setTimeout(processContentEmbeds, 300);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.editbored = window.editbored || {};
    window.editbored.init = init;
    window.editbored.refresh = function() {
        findTextareas().forEach(wrapTextarea);
    };
})();
