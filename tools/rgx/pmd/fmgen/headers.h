#ifndef WIN_HEADERS_H
#define WIN_HEADERS_H

#ifdef HAVE_CONFIG_H
# include "config.h"
#endif

#define STRICT
#define WIN32_LEAN_AND_MEAN

#ifdef HAVE_WINDOWS_H
# include <windows.h>
#endif
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <assert.h>

#ifdef _MSC_VER
	#undef max
	#define max __max	// Registro Gamer: __max do MSVC
	#undef min
	#define min __min	// Registro Gamer
#endif

#ifndef WINDOWS
# include "compat.h"
#endif

#endif	// WIN_HEADERS_H
