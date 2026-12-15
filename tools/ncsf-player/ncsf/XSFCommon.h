// Registro Gamer: versão mínima do XSFCommon.h do in_xsf (o original é do framework do Winamp); só o que o SSEQPlayer usa
#pragma once
#include <cmath>
#include <limits>
#include <type_traits>
template<typename T> inline typename std::enable_if_t<std::is_floating_point_v<T>, bool> fEqual(T x, T y, int N = 1)
{
	T diff = std::abs(x - y);
	T tolerance = N * std::numeric_limits<T>::epsilon();
	return diff <= tolerance * std::abs(x) && diff <= tolerance * std::abs(y);
}
