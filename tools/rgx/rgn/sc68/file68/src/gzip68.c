/*
 * @file    gzip68.c
 * @brief   gzip file loader
 * @author  http://sourceforge.net/users/benjihan
 *
 * Copyright (c) 1998-2016 Benjamin Gerard
 *
 * This program is free software: you can redistribute it and/or
 * modify it under the terms of the GNU General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.
 *
 * If not, see <http://www.gnu.org/licenses/>.
 *
 */

#ifdef HAVE_CONFIG_H
# include "config.h"
#endif
#include "file68_private.h"
#include <string.h>
#include "file68_api.h"
#include "file68_zip.h"

#ifdef HAVE_STDLIB_H
# include <stdlib.h>
#endif
#ifdef HAVE_STRING_H
# include <string.h>
#endif

#ifdef HAVE_STDINT_H
# include <stdint.h>
typedef uint8_t byte;
#else
typedef unsigned char byte;
#endif

#ifdef FILE68_Z
# include <zlib.h>
/* gzip flag byte (from gzio.c) */
# define ASCII_FLAG   0x01 /* bit 0 set: file probably ascii text   */
# define HEAD_CRC     0x02 /* bit 1 set: header CRC present         */
# define EXTRA_FIELD  0x04 /* bit 2 set: extra field present        */
# define ORIG_NAME    0x08 /* bit 3 set: original file name present */
# define COMMENT      0x10 /* bit 4 set: file comment present       */
# define RESERVED     0xE0 /* bits 5..7: reserved                   */
#else
# define Z_DEFLATED   8 /* From zlib.h */
#endif

/* gzip magic header */
static byte gz_magic[] = {0x1f, (char)0x8b, Z_DEFLATED};

int gzip68_is_magic(const void * buffer)
{
  return !memcmp(gz_magic, buffer, sizeof(gz_magic));
}

#ifdef FILE68_Z

#include "file68_err.h"

#include <errno.h>
#include <sys/types.h>
#include <sys/stat.h>
#include <fcntl.h>
#ifdef HAVE_STRING_H
# include <string.h>
#endif

#ifdef _MSC_VER
# include <stdio.h>
# define __STDC__ 0
# include <io.h>
#elif defined(HAVE_UNISTD_H)
# include <unistd.h>
#endif


static int is_gz(int fd, int len)
{
  byte magic[sizeof(gz_magic)];
  int inflate_len = -1;

  /* header + inflate len */
  if (len < 10+4) {
    goto error;
  }

  /* Read and check magic. */
  if (read(fd, magic, sizeof(magic)) != sizeof(magic) ||
      memcmp(magic, gz_magic, sizeof(magic))) {
    goto error;
  }

  /* Get uncompressed size at the end of file.
   */
  if (lseek(fd, -4, SEEK_END) == (off_t) -1) {
    goto error;
  } else {
    unsigned char buffer[4];
    if(read(fd, buffer, 4) != 4) {
      goto error;
    }
    inflate_len =
      buffer[0]
      | (buffer[1] << 8)
      | (buffer[2] << 16)
      | (buffer[3] << 24);
    if (inflate_len < 0) {
      inflate_len = -1;
    }
  }
error:

  /* Rewind */
  lseek(fd, 0, SEEK_SET);
  return inflate_len;
}

/* Windows opens streams in Text mode by default. */
#ifndef _O_BINARY
# ifdef O_BINARY
#  define _O_BINARY O_BINARY
# else
#  define _O_BINARY 0
# endif
#endif

void *gzip68_load(const char *fname, int *ptr_ulen)
{
  int fd, err;
  gzFile f = 0;
  int ulen = 0;
  void * uncompr = 0;
  off_t len;
  const int omode = O_RDONLY | _O_BINARY;

  fd = open(fname, omode);
  if (fd == -1) {
    error68("gzip68: load '%s' -- %s", fname, strerror(errno));
    goto error;
  }

  len = lseek(fd, 0, SEEK_END);
  if (len == (off_t) -1) {
    error68("gzip68: load '%s' -- %s", fname, strerror(errno));
    goto error;
  }

  if (lseek(fd, 0, SEEK_SET) != 0) {
    error68("gzip68: load '%s' -- %s", fname, strerror(errno));
    goto error;
  }

  ulen = is_gz(fd, len);
  if (ulen == -1) {
    ulen = len;
  }

  f = gzdopen(fd, "rb");
  if (!f) {
    error68("gzip68: load '%s' -- %s", fname, gzerror(f, &err));
    goto error;
  }
  fd = 0; /* $$$ Closed by gzclose(). Verify fdopen() rules. */

  uncompr = malloc(ulen);
  if (!uncompr) {
    error68("gzip68: load '%s' -- alloc error", fname);
    goto error;
  }
  len = gzread(f, uncompr, ulen);

  if (len != ulen) {
    error68("gzip68: load '%s' -- read error (%s)",fname, gzerror(f, &err));
    goto error;
  }
  goto end;

error:
  if (uncompr) {
    free(uncompr);
    uncompr = 0;
    ulen = 0;
  }

end:
  if (fd) {
    close(fd);
  }
  if (f) {
    gzclose(f);
  }
  if (ptr_ulen) {
    *ptr_ulen = ulen;
  }

  return uncompr;
}

int gzip68_buffer(void * dst, int dsize, const void * src, int csize)
{
  const struct {
    byte magic[2]; /* gz header                */
    byte method;   /* method (Z_DEFLATED)      */
    byte flags;    /* Xtra,name,comment...     */
    byte info[6];  /* time, xflags and OS code */
  } * header = src;
  int err = -(!dst || !src || csize < sizeof(*header) || dsize <= 0);
  byte crc[2];
  z_stream c_stream;

  for (;;) {
    int len = sizeof(*header), flags;
    byte * d = (byte *)dst;
    const byte * s = (const byte *) src;

    /* check gzip header */
    if (0
        || gz_magic[0] != header->magic[0]
        || gz_magic[1] != header->magic[1]
        || header->method != Z_DEFLATED
        || (header->flags & RESERVED) != 0) {
      err = -1;
      break;
    }

    /* Skip the extra field. */
    if ((header->flags & EXTRA_FIELD) != 0) {
      if (len + 2 < csize)
        len += s[len] + (s[len+1]<<8);
      len += 2;
    }

    /* Skip the original file name & .gz file comment. */
    flags = header->flags & (ORIG_NAME|COMMENT);
    while (len < csize && flags) {
      if (flags & ORIG_NAME) {
        flags &= ~ORIG_NAME;
      } else {
        flags &= ~COMMENT;
      }
      while (len < csize && !!s[len++])
        ;
    }

    /* Skip the header crc */
    if (header->flags & HEAD_CRC) {
      if (len + 2 < csize) {
        crc[0] = s[len+0];
        crc[1] = s[len+1];
      } else {
        crc[0] = crc[1] = 0;
      }
      len += 2;
    }

    /* Deflate now  */
    if (len < csize) {
      const int z_flush_mode = Z_FINISH;

      memset(&c_stream,0,sizeof(c_stream));
      err = -(Z_OK != inflateInit2(&c_stream, -MAX_WBITS));
      if (err)
        break;

      c_stream.next_in   = (byte *)(s + len);
      c_stream.avail_in  = csize - len;
      c_stream.next_out  = d;
      c_stream.avail_out = dsize;
      err = inflate(&c_stream, z_flush_mode);
      inflateEnd(&c_stream);
      if (err != Z_STREAM_END) {
        err = -1;
      } else {
        err = c_stream.total_out;
      }
    } else {
      err = -1;
    }
    break;
  }

  return err;
}

#else

#include "file68_err.h"

void *gzip68_load(const char *fname, int *ptr_ulen)
{
  if (ptr_ulen) *ptr_ulen=0;
  error68("gzip68: *NOT SUPPORTED*");
  return 0;
}

/* Registro Gamer: um inflate pequeno, para nao depender da zlib (so abre os replays embutidos) */
typedef struct { const unsigned char * p, * f; unsigned b; int n, e; unsigned char * o; int k, m; } rg_inf;
static int rg_bits(rg_inf * z, int q) { unsigned v; while (z->n < q) { if (z->p >= z->f) { z->e = 1; return 0; } z->b |= (unsigned)*z->p++ << z->n; z->n += 8; } v = z->b & ((1u << q) - 1); z->b >>= q; z->n -= q; return (int)v; }
typedef struct { short c[16], s[288]; } rg_huf;
static void rg_faz(rg_huf * h, const unsigned char * l, int n) { short o[16]; int i; memset(h->c, 0, sizeof h->c); for (i = 0; i < n; ++i) h->c[l[i]]++; h->c[0] = 0; o[1] = 0; for (i = 1; i < 15; ++i) o[i+1] = o[i] + h->c[i]; for (i = 0; i < n; ++i) if (l[i]) h->s[o[l[i]]++] = (short)i; }
static int rg_sim(rg_inf * z, const rg_huf * h) { int c = 0, f = 0, x = 0, i; for (i = 1; i < 16; ++i) { c |= rg_bits(z, 1); if (z->e) return -1; if (c - h->c[i] < f) return h->s[x + c - f]; x += h->c[i]; f = (f + h->c[i]) << 1; c <<= 1; } z->e = 1; return -1; }
int gzip68_buffer(void * dst, int dsize, const void * src, int csize)
{
  static const short LB[29] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258}, LX[29] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0};
  static const short DB[30] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577}, DX[30] = {0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13};
  static const unsigned char OR[19] = {16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15};
  const unsigned char * s = (const unsigned char *)src; rg_inf z; int fim, i, g; rg_huf L, D; unsigned char l[320];
  if (csize < 18 || s[0] != 31 || s[1] != 139) return -1;
  g = s[3]; i = 10; if (g & 4) i += 2 + s[10] + (s[11] << 8); if (g & 8) while (i < csize && s[i++]); if (g & 16) while (i < csize && s[i++]); if (g & 2) i += 2;
  memset(&z, 0, sizeof z); z.p = s + i; z.f = s + csize; z.o = (unsigned char *)dst; z.m = dsize;
  do {
    int t; fim = rg_bits(&z, 1); t = rg_bits(&z, 2);
    if (t == 0) { int n; z.b = 0; z.n = 0; if (z.p + 4 > z.f) return -1; n = z.p[0] | (z.p[1] << 8); z.p += 4; if (n > z.f - z.p || z.k + n > z.m) return -1; memcpy(z.o + z.k, z.p, n); z.k += n; z.p += n; continue; }
    if (t == 1) { for (i = 0; i < 288; ++i) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8; rg_faz(&L, l, 288); for (i = 0; i < 30; ++i) l[i] = 5; rg_faz(&D, l, 30); }
    else if (t == 2) {
      int nl = rg_bits(&z, 5) + 257, nd = rg_bits(&z, 5) + 1, nc = rg_bits(&z, 4) + 4; unsigned char c[19]; memset(c, 0, 19); for (i = 0; i < nc; ++i) c[OR[i]] = (unsigned char)rg_bits(&z, 3); rg_faz(&L, c, 19);
      for (i = 0; i < nl + nd && !z.e; ) { int y = rg_sim(&z, &L), v = 0, r; if (y < 0) return -1; if (y < 16) { l[i++] = (unsigned char)y; continue; } if (y == 16) { if (!i) return -1; v = l[i-1]; r = 3 + rg_bits(&z, 2); } else r = y == 17 ? 3 + rg_bits(&z, 3) : 11 + rg_bits(&z, 7); if (i + r > nl + nd) return -1; while (r--) l[i++] = (unsigned char)v; }
      { unsigned char d[32]; memset(d, 0, 32); memcpy(d, l + nl, nd > 32 ? 32 : nd); rg_faz(&D, d, nd > 32 ? 32 : nd); } rg_faz(&L, l, nl);
    } else return -1;
    while (!z.e) {
      int y = rg_sim(&z, &L), n, d; if (y < 0 || y == 256) break; if (y < 256) { if (z.k >= z.m) return -1; z.o[z.k++] = (unsigned char)y; continue; }
      y -= 257; if (y > 28) return -1; n = LB[y] + rg_bits(&z, LX[y]); y = rg_sim(&z, &D); if (y < 0 || y > 29) return -1; d = DB[y] + rg_bits(&z, DX[y]); if (d > z.k || z.k + n > z.m) return -1; while (n--) { z.o[z.k] = z.o[z.k - d]; z.k++; }
    }
  } while (!fim && !z.e);
  return z.e ? -1 : z.k;
}

#endif /* #ifdef HAVE_ZLIB_H */
