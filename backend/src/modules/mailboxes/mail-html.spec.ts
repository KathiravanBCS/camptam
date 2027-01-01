import { sanitizeEmailHtml } from './mail-html';

describe('sanitizeEmailHtml', () => {
  it('removes scripts, handlers, frames, forms and javascript links', () => {
    const { html } = sanitizeEmailHtml(
      '<p onclick="x()">Hi</p><script>alert(1)</script><iframe src="https://evil.test"></iframe>' +
        '<form action="https://evil.test"><input name="pw"></form><a href="javascript:alert(1)">bad</a>' +
        '<style>body{background:url(https://evil.test/x)}</style><svg onload="x()"></svg>',
    );

    expect(html).toBe(
      '<p>Hi</p><a target="_blank" rel="noopener noreferrer nofollow">bad</a>',
    );
  });

  it('blocks remote images and counts them, keeps small inline images', () => {
    const { html, remoteImagesBlocked } = sanitizeEmailHtml(
      '<img src="https://tracker.test/pixel.gif"><img src="//tracker.test/p.gif">' +
        '<img src="data:image/png;base64,AAAA" alt="logo"><img src="data:text/html;base64,PHNjcmlwdD4=">',
    );

    expect(remoteImagesBlocked).toBe(3);
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).not.toContain('tracker.test');
    expect(html).not.toContain('text/html');
  });

  it('makes links open safely and keeps mailto links', () => {
    const { html } = sanitizeEmailHtml(
      '<a href="https://example.com/a">a</a><a href="mailto:x@y.com">m</a>',
    );

    expect(html).toContain(
      'href="https://example.com/a" target="_blank" rel="noopener noreferrer nofollow"',
    );
    expect(html).toContain('href="mailto:x@y.com"');
  });
});
