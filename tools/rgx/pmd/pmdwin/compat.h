#ifndef PMDWIN_COMPAT_H
#define PMDWIN_COMPAT_H

#include <stdio.h>

typedef unsigned char BYTE;
typedef unsigned short WORD;
typedef unsigned long DWORD;
#ifndef _MSC_VER	/* Registro Gamer: no MSVC _int64 ja existe */
typedef long long _int64;
#endif

#ifndef HAVE_STRNICMP
# ifdef _MSC_VER	/* Registro Gamer */
#  define strnicmp _strnicmp
# else
#  define strnicmp strncasecmp
# endif
#endif

#ifndef HAVE__ISMBBLEAD
# define _ismbblead(c) \
   (((c) >= 0x80) && ((c) <= 0x9F) || \
    ((c) >= 0xE0) && ((c) <= 0xFC))
#endif

#ifndef HAVE__MBSRCHR
# define _mbsrchr(s,c) \
   strrchr((char *)(s), (c))
#endif

#ifndef MAX_PATH
# define MAX_PATH FILENAME_MAX
#endif

#ifndef _MAX_PATH
# define _MAX_PATH MAX_PATH
#endif

#ifndef MAX_DRIVE
# define _MAX_DRIVE FILENAME_MAX
#endif

#ifndef MAX_DIR
# define _MAX_DIR FILENAME_MAX
#endif

#ifndef MAX_FNAME
# define _MAX_FNAME FILENAME_MAX
#endif

#ifndef MAX_EXT
# define _MAX_EXT FILENAME_MAX
#endif

#ifdef WIN32
# define PATH_DELIMIT_CHR '\\'
# define PATH_DELIMIT_STR "\\"
#else
# define PATH_DELIMIT_CHR '/'
# define PATH_DELIMIT_STR "/"
#endif

#ifndef WIN32
# define __declspec(x)
# define WINAPI
#endif
#ifndef WINAPI	/* Registro Gamer: MSVC sem windows.h */
# define WINAPI
#endif

#ifdef __GNUC__
# define __PACKED__ __attribute__((packed))
#else
# define __PACKED__	/* Registro Gamer: MSVC */
#endif

#endif /* PMDWIN_COMPAT_H */
