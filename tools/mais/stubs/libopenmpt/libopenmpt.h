// Registro Gamer: em vez de tocar, guarda o módulo montado (o player tem o próprio libopenmpt)
#pragma once
#include <cstdint>
#include <cstddef>
struct openmpt_module; struct openmpt_module_ext; void rgm_guarda(const void*, long, const char*);
static inline void openmpt_log_func_silent(const char*, void*) {} static inline int openmpt_error_func_ignore(int, void*) { return 0; }
template <class... A> static inline openmpt_module_ext* openmpt_module_ext_create_from_memory(const void* d, size_t n, A...) { rgm_guarda(d, (long)n, "mod"); return nullptr; }
template <class... A> static inline openmpt_module* openmpt_module_ext_get_module(A...) { return nullptr; }
template <class... A> static inline int openmpt_module_get_num_channels(A...) { return 0; }
template <class... A> static inline double openmpt_module_get_duration_seconds(A...) { return 0; }
template <class... A> static inline int openmpt_module_ctl_set_integer(A...) { return 0; }
template <class... A> static inline int openmpt_module_set_repeat_count(A...) { return 0; }
template <class... A> static inline int openmpt_module_set_render_param(A...) { return 0; }
template <class... A> static inline size_t openmpt_module_read_interleaved_stereo(A...) { return 0; }
template <class... A> static inline size_t openmpt_module_read_interleaved_float_stereo(A...) { return 0; }
template <class... A> static inline size_t openmpt_module_read_stereo(A...) { return 0; }
template <class... A> static inline size_t openmpt_module_read_float_stereo(A...) { return 0; }
template <class... A> static inline double openmpt_module_set_position_order_row(A...) { return 0; }
static inline void openmpt_module_ext_destroy(openmpt_module_ext*) {} static inline void openmpt_module_destroy(openmpt_module*) {}
enum { OPENMPT_MODULE_RENDER_MASTERGAIN_MILLIBEL = 1, OPENMPT_MODULE_RENDER_STEREOSEPARATION_PERCENT, OPENMPT_MODULE_RENDER_INTERPOLATIONFILTER_LENGTH, OPENMPT_MODULE_RENDER_VOLUMERAMPING_STRENGTH };
#define LIBOPENMPT_EXT_C_INTERFACE_INTERACTIVE2 "i2"
struct openmpt_module_ext_interface_interactive2 { int (*set_channel_panning)(openmpt_module_ext*, int, double); };
template <class... A> static inline int openmpt_module_ext_get_interface(A...) { return 0; }
