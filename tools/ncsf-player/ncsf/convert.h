// Registro Gamer: no in_xsf este cabeçalho vem do framework do Winamp; o SSEQPlayer só usa ToIntegral
#pragma once
#include <type_traits>
struct ConvertFuncs
{
	template<typename T> static constexpr typename std::enable_if_t<std::is_enum_v<T>, std::underlying_type_t<T>> ToIntegral(const T &e)
	{
		return static_cast<std::underlying_type_t<T>>(e);
	}
};
