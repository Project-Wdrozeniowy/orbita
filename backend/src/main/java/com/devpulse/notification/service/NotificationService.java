package com.devpulse.notification.service;

import com.devpulse.auth.entity.User;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.common.dto.PagedResponse;
import com.devpulse.exception.AppException;
import com.devpulse.forum.entity.CommentStatus;
import com.devpulse.forum.repository.CommentDestinationRow;
import com.devpulse.forum.repository.CommentRepository;
import com.devpulse.notification.dto.NotificationDestinationDto;
import com.devpulse.notification.dto.NotificationDestinationDto.UnavailableReason;
import com.devpulse.notification.dto.NotificationDto;
import com.devpulse.notification.entity.Notification;
import com.devpulse.notification.entity.NotificationType;
import com.devpulse.notification.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.devpulse.forum.security.ForumAuthorities.isAdmin;
import static com.devpulse.forum.security.ForumAuthorities.isUser;

/**
 * The caller's notifications: list, mark read and delete.
 *
 * <p>Every operation works on the caller's own notifications only; another
 * user's notification answers 403. The features that cause notifications
 * decide whom to notify and store them with {@link #send} (comments under
 * PWDRZ-142); after-commit real-time invalidation is PWDRZ-104.
 *
 * <p>{@code COMMENT_ON_POST} and {@code REPLY_TO_COMMENT} notifications relate
 * to a comment and carry the discussion they lead to, checked against what the
 * recipient may read when the notification is read: the post must not be
 * deleted or a draft the recipient may not read, and the comment must still be
 * visible. Otherwise the destination is unavailable and names no post or
 * comment. A discussion stays reachable when only its post is hidden because
 * the author's account is pending deletion or erased, and a comment by such an
 * account leads to its discussion; whatever names the account or its post is
 * left out. The comments of a page are resolved in one query.
 */
@Service
@RequiredArgsConstructor
public class NotificationService {

    public static final int MAX_PAGE_SIZE = 50;

    /** {@code entity_type} of a notification about a comment. */
    static final String COMMENT_ENTITY = "COMMENT";

    /** Types that lead to a comment in its discussion. */
    private static final Set<NotificationType> DISCUSSION_TYPES =
            EnumSet.of(NotificationType.COMMENT_ON_POST, NotificationType.REPLY_TO_COMMENT);

    private final NotificationRepository notificationRepository;
    private final CommentRepository commentRepository;
    private final AuthenticatedUserResolver currentUser;
    private final org.springframework.context.ApplicationEventPublisher events;

    /**
     * Stores one unread notification per recipient. Joins the caller's
     * transaction, so the notifications are kept only if the change that
     * caused them is.
     *
     * @param recipientIds users to notify; nothing is stored when empty
     * @param sender       the user whose action caused the notifications
     * @param entityType   {@code POST} or {@code COMMENT}
     * @param entityId     id of the post or comment the notifications relate to
     */
    @Transactional
    public void send(Collection<Long> recipientIds, User sender, NotificationType type,
                     String entityType, Long entityId, String message) {
        var saved = notificationRepository.saveAll(recipientIds.stream()
                .map(recipientId -> Notification.builder()
                        .recipientId(recipientId)
                        .sender(sender)
                        .type(type)
                        .entityType(entityType)
                        .entityId(entityId)
                        .message(message)
                        .build())
                .toList());
        saved.forEach(notification -> events.publishEvent(new NotificationPublication.Created(
                notification.getRecipientId(), notification.getId())));
    }

    /**
     * The caller's notifications, newest first; only unread ones when {@code unreadOnly}.
     *
     * @throws AppException HTTP 400 if the page or size is out of range
     */
    @Transactional(readOnly = true)
    public PagedResponse<NotificationDto> list(int page, int size, boolean unreadOnly) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new AppException("page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE,
                    HttpStatus.BAD_REQUEST);
        }
        Long recipientId = currentUser.currentUser().getId();
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")));
        Page<Notification> notifications = unreadOnly
                ? notificationRepository.findByRecipientIdAndReadFalse(recipientId, pageable)
                : notificationRepository.findByRecipientId(recipientId, pageable);
        Map<Long, CommentDestinationRow> comments = comments(notifications.getContent());
        return PagedResponse.from(notifications, notification -> view(notification, comments));
    }

    /**
     * Marks one of the caller's notifications as read; marking it again changes nothing.
     *
     * @throws AppException HTTP 404 if it does not exist; HTTP 403 if it belongs to another user
     */
    @Transactional
    public NotificationDto markRead(Long id) {
        Notification notification = ownNotification(id);
        notification.setRead(true);
        Notification saved = notificationRepository.saveAndFlush(notification);
        return view(saved, comments(List.of(saved)));
    }

    /** Marks all of the caller's notifications as read. */
    @Transactional
    public void markAllRead() {
        notificationRepository.markAllRead(currentUser.currentUser().getId());
    }

    /**
     * Deletes one of the caller's notifications.
     *
     * @throws AppException HTTP 404 if it does not exist; HTTP 403 if it belongs to another user
     */
    @Transactional
    public void delete(Long id) {
        notificationRepository.delete(ownNotification(id));
    }

    /** The comments the discussion notifications among {@code notifications} lead to, by comment id, in one query. */
    private Map<Long, CommentDestinationRow> comments(List<Notification> notifications) {
        List<Long> ids = notifications.stream().filter(NotificationService::leadsToDiscussion)
                .map(Notification::getEntityId).distinct().toList();
        return ids.isEmpty() ? Map.of() : commentRepository.findDestinations(ids).stream()
                .collect(Collectors.toMap(CommentDestinationRow::commentId, Function.identity()));
    }

    private static boolean leadsToDiscussion(Notification notification) {
        return DISCUSSION_TYPES.contains(notification.getType())
                && COMMENT_ENTITY.equals(notification.getEntityType())
                && notification.getEntityId() != null;
    }

    /** The notification for the current caller; only discussion notifications have a destination. */
    private static NotificationDto view(Notification notification, Map<Long, CommentDestinationRow> comments) {
        if (!leadsToDiscussion(notification)) {
            return NotificationDto.from(notification, null, false);
        }
        CommentDestinationRow comment = comments.get(notification.getEntityId());
        return NotificationDto.from(notification,
                destination(comment, SecurityContextHolder.getContext().getAuthentication()),
                comment != null && comment.postAuthorHidden());
    }

    private static NotificationDestinationDto destination(CommentDestinationRow comment, Authentication caller) {
        if (comment == null) {
            return NotificationDestinationDto.unavailable(UnavailableReason.COMMENT_UNAVAILABLE);
        }
        if (!mayRead(comment, caller)) {
            return NotificationDestinationDto.unavailable(UnavailableReason.POST_UNAVAILABLE);
        }
        if (comment.commentAuthorHidden() && comment.commentStatus() != CommentStatus.HIDDEN) {
            return NotificationDestinationDto.at(comment.postSlug(), null);
        }
        if (comment.commentStatus() != CommentStatus.VISIBLE) {
            return NotificationDestinationDto.unavailable(UnavailableReason.COMMENT_UNAVAILABLE);
        }
        return NotificationDestinationDto.at(comment.postSlug(), comment.commentId());
    }

    /** The same rule as reading a post: not deleted, and a draft only for its author and admins. */
    private static boolean mayRead(CommentDestinationRow comment, Authentication caller) {
        return switch (comment.postStatus()) {
            case PUBLISHED, LOCKED -> true;
            case DELETED -> false;
            case DRAFT -> !comment.postAuthorHidden()
                    && (isAdmin(caller) || isUser(caller, comment.postAuthor()));
        };
    }

    private Notification ownNotification(Long id) {
        Long callerId = currentUser.currentUser().getId();
        Notification notification = notificationRepository.findById(id)
                .orElseThrow(() -> new AppException("Notification not found", HttpStatus.NOT_FOUND));
        if (!notification.getRecipientId().equals(callerId)) {
            throw new AppException("Only the recipient can change a notification", HttpStatus.FORBIDDEN);
        }
        return notification;
    }
}
