import sanitizeHtml from 'sanitize-html';

const safeSchemes = ['http', 'https', 'mailto', 'tel'];

/**
 * Makes an email's HTML safe to show: no scripts, forms, frames, event handlers or styles that load things,
 * remote images are removed (they are how senders track who opened a message), and every link opens in a new
 * tab without passing on the referrer. The viewer still shows this inside a sandboxed frame as a second layer.
 */
export function sanitizeEmailHtml(html: string): {
  html: string;
  remoteImagesBlocked: number;
} {
  let blocked = 0;
  const clean = sanitizeHtml(html, {
    allowedTags: [
      'a',
      'abbr',
      'b',
      'blockquote',
      'br',
      'caption',
      'code',
      'col',
      'colgroup',
      'dd',
      'div',
      'dl',
      'dt',
      'em',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'hr',
      'i',
      'img',
      'li',
      'ol',
      'p',
      'pre',
      's',
      'small',
      'span',
      'strong',
      'sub',
      'sup',
      'table',
      'tbody',
      'td',
      'tfoot',
      'th',
      'thead',
      'tr',
      'u',
      'ul',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      td: ['colspan', 'rowspan', 'align'],
      th: ['colspan', 'rowspan', 'align'],
      '*': ['dir', 'lang'],
    },
    allowedSchemes: safeSchemes,
    allowedSchemesByTag: { img: ['data'] },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
      }),
    },
    exclusiveFilter: (frame) => {
      if (frame.tag !== 'img') return false;

      const src = frame.attribs.src ?? '';

      if (/^data:image\/(png|gif|jpe?g|webp);base64,/i.test(src)) return false;

      blocked += 1;

      return true;
    },
  });

  return { html: clean, remoteImagesBlocked: blocked };
}
